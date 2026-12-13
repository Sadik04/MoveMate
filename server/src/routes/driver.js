// Sprint 5 (PB-10, PB-11): the driver's jobs, accept / reject a dispatch,
// transit status (D4) and live GPS position sharing (D3).
const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
const {
  findBooking, notify, publishBookingChange, agencyStaffIds, BOOKING_SELECT, toBooking, taka,
  TRANSIT_STEPS, TRANSIT_LABEL, TRACKING_STATUSES,
} = require('../services/bookings');
const { recordPosition, truckPosition, trackingView, endSession } = require('../services/tracking');
const { createInvoice } = require('../services/invoice');
const events = require('../services/events');
const { UUID_RE } = require('../utils/estimateValidation');

const router = express.Router();
const driverOnly = [authenticate, authorize('driver')];

/** The next status the driver can tap, or null. */
function nextStatus(job) {
  if (job.status === 'confirmed') return null; // accept the dispatch first
  const i = TRANSIT_STEPS.indexOf(job.status);
  return i >= 0 && i < TRANSIT_STEPS.length - 1 ? TRANSIT_STEPS[i + 1] : null;
}

/** A job as the driver app shows it (D1/D2). */
function toJob(b) {
  const awaiting = b.status === 'confirmed' && (b.assignment?.driverResponse === 'awaiting' || !b.assignment?.driverResponse);
  return {
    ...b,
    vehiclePlate: b.assignment?.vehicle.plateNo || null,
    needsResponse: awaiting,
    nextStatus: nextStatus(b),
    nextLabel: nextStatus(b) ? TRANSIT_LABEL[nextStatus(b)] : null,
  };
}

async function loadJob(req, res) {
  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Not Found', message: 'Job not found.' });
    return null;
  }
  const job = await findBooking('b.id = $1 AND b.driver_id = $2', [req.params.id, req.user.id]);
  if (!job) res.status(404).json({ error: 'Not Found', message: 'Job not found.' });
  return job;
}

/** GET /api/driver/jobs  (D1) - current jobs first, then the last few completed ones */
router.get('/driver/jobs', driverOnly, async (req, res) => {
  const [active, done] = await Promise.all([
    db.query(
      `${BOOKING_SELECT} WHERE b.driver_id = $1 AND b.status NOT IN ('completed', 'cancelled')
        ORDER BY (b.status IN ('dispatched', 'arrived_at_pickup', 'in_transit')) DESC, b.move_date LIMIT 20`,
      [req.user.id],
    ),
    db.query(
      `${BOOKING_SELECT} WHERE b.driver_id = $1 AND b.status = 'completed' ORDER BY b.completed_at DESC NULLS LAST LIMIT 5`,
      [req.user.id],
    ),
  ]);
  res.json({
    screen: 'D1 Assigned Jobs',
    jobs: active.rows.map(toBooking).map(toJob),
    completed: done.rows.map(toBooking).map(toJob),
  });
});

/** GET /api/driver/jobs/:id  (D2 job details + D3 map data) */
router.get('/driver/jobs/:id', driverOnly, async (req, res) => {
  const job = await loadJob(req, res);
  if (!job) return undefined;
  const [tracking, position] = await Promise.all([trackingView(job), truckPosition(job)]);
  return res.json({ job: toJob(job), tracking, position });
});

/** POST /api/driver/jobs/:id/accept  - accept a new dispatch → status "Dispatched" */
router.post('/driver/jobs/:id/accept', driverOnly, async (req, res) => {
  const job = await loadJob(req, res);
  if (!job) return undefined;
  if (!toJob(job).needsResponse) {
    return res.status(409).json({ error: 'Conflict', message: 'This job is not waiting for your answer.' });
  }
  const staff = await agencyStaffIds(db, job.agency.id);
  let eta;
  await db.withTransaction(async (client) => {
    await client.query(
      `UPDATE bookings SET status = 'dispatched', driver_response = 'accepted', driver_responded_at = now(), status_updated_at = now()
        WHERE id = $1`,
      [job.id],
    );
    await client.query("UPDATE vehicles SET status = 'on_job' WHERE id = $1 AND status <> 'maintenance'", [job.assignment.vehicle.id]);
    const position = await truckPosition(job, client);
    eta = await recordPosition(client, job, position, 'dispatched', { force: true });
    let etaText = '';
    if (eta.etaMin > 0) etaText = ` About ${eta.etaMin} min to pickup.`;
    else if (eta.etaMin === 0) etaText = ' The truck is already close by.';
    await notify(client, [job.customer.id], `${job.bookingNo}: truck dispatched`,
      `${job.assignment.driver.name} accepted your move and is heading to ${job.pickup.address}.${etaText} Track it live in the app.`, job.id);
    await notify(client, staff, `${job.bookingNo}: driver accepted`,
      `${job.assignment.driver.name} accepted the job with truck ${job.assignment.vehicle.plateNo}.`, job.id);
    publishBookingChange(client, job, staff, { status: 'dispatched' });
  });
  return res.json({ job: toJob(await findBooking('b.id = $1', [job.id])), eta });
});

/** POST /api/driver/jobs/:id/reject  Body: { reason } - the agency assigns someone else */
router.post('/driver/jobs/:id/reject', driverOnly, async (req, res) => {
  const job = await loadJob(req, res);
  if (!job) return undefined;
  const reason = String(req.body?.reason || '').trim();
  if (reason.length < 5 || reason.length > 300) {
    return res.status(400).json({ error: 'Validation failed', message: 'Tell the agency why (5–300 characters).', fields: { reason: 'Give a reason (at least 5 characters).' } });
  }
  if (!toJob(job).needsResponse) {
    return res.status(409).json({ error: 'Conflict', message: 'You already accepted this job. Call the agency if you cannot do it.' });
  }
  const staff = await agencyStaffIds(db, job.agency.id);
  await db.withTransaction(async (client) => {
    await client.query(
      `UPDATE bookings SET driver_id = NULL, driver_response = 'rejected', driver_reject_reason = $2, driver_responded_at = now()
        WHERE id = $1`,
      [job.id, reason],
    );
    await notify(client, staff, `${job.bookingNo}: driver declined`,
      `${job.assignment.driver.name} cannot do this job: "${reason}". Please assign another driver.`, job.id);
    publishBookingChange(client, job, staff, { status: 'confirmed', alsoNotify: [req.user.id] });
  });
  return res.json({ ok: true });
});

const STATUS_MESSAGE = {
  arrived_at_pickup: (j) => [`${j.bookingNo}: truck arrived`, `${j.assignment.driver.name} has arrived at ${j.pickup.address}. Loading starts now.`],
  in_transit: (j, eta) => [`${j.bookingNo}: in transit`, `Your belongings are on the way to ${j.dropoff.address}.${eta?.etaMin ? ` ETA about ${eta.etaMin} min.` : ''}`],
  completed: (j, eta, inv) => [`${j.bookingNo}: move completed`, `Delivered to ${j.dropoff.address}. Invoice ${inv.invoiceNo}: total ${taka(inv.total)}, paid ${taka(inv.advancePaid)}, balance ${taka(inv.balanceDue)}.`],
};

/** POST /api/driver/jobs/:id/status  Body: { status } - must be the next step (D4) */
router.post('/driver/jobs/:id/status', driverOnly, async (req, res) => {
  const job = await loadJob(req, res);
  if (!job) return undefined;
  const status = String(req.body?.status || '');
  if (!TRANSIT_STEPS.includes(status) || status === 'dispatched') {
    return res.status(400).json({ error: 'Validation failed', message: 'Status must be arrived_at_pickup, in_transit or completed.', fields: { status: 'Unknown status.' } });
  }
  const expected = nextStatus(job);
  if (status !== expected) {
    return res.status(409).json({
      error: 'Conflict',
      message: expected ? `Next step is "${TRANSIT_LABEL[expected]}".` : (job.status === 'confirmed' ? 'Accept the job first.' : 'This job is already completed.'),
    });
  }
  const staff = await agencyStaffIds(db, job.agency.id);
  let invoice = null;
  let eta = null;
  await db.withTransaction(async (client) => {
    await client.query(
      `UPDATE bookings SET status = $2::booking_status, status_updated_at = now(),
              completed_at = CASE WHEN $2::booking_status = 'completed' THEN now() ELSE completed_at END
        WHERE id = $1`,
      [job.id, status],
    );
    if (status === 'completed') {
      await endSession(client, job.id);
      await client.query("UPDATE vehicles SET status = 'available' WHERE id = $1 AND status = 'on_job'", [job.assignment.vehicle.id]);
      invoice = await createInvoice(client, job.id); // PB-10: "Completed" creates the invoice
    } else {
      const position = await truckPosition(job, client);
      eta = await recordPosition(client, job, position, status, { force: true });
    }
    const [title, message] = STATUS_MESSAGE[status](job, eta, invoice);
    await notify(client, [job.customer.id, ...staff], title, message, job.id);
    publishBookingChange(client, job, staff, { status });
  });
  return res.json({ job: toJob(await findBooking('b.id = $1', [job.id])), eta, invoice });
});

const isCoord = (v, max) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;

/**
 * POST /api/driver/jobs/:id/location  - sent every 5 s while on the job (D3)
 * Body: { lat, lng, heading?, speed? (m/s, as phones report it), accuracy? (m), source? ('device' | 'demo') }
 */
router.post('/driver/jobs/:id/location', driverOnly, async (req, res) => {
  const job = await loadJob(req, res);
  if (!job) return undefined;
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  if (!isCoord(lat, 90) || !isCoord(lng, 180)) {
    return res.status(400).json({ error: 'Validation failed', message: 'lat and lng must be valid GPS coordinates.', fields: { lat: 'Invalid', lng: 'Invalid' } });
  }
  // Optional GPS details; bad or missing values are simply left out.
  const opt = (v, min, max) => {
    const n = Number(v);
    return v === undefined || v === null || v === '' || !Number.isFinite(n) || n < min || n > max ? null : n;
  };
  const heading = opt(req.body?.heading, 0, 360);
  const speed = opt(req.body?.speed, 0, 70); // m/s (≈250 km/h)
  const accuracy = opt(req.body?.accuracy, 0, 100000);
  const gps = {
    lat, lng,
    heading: heading === null ? null : Math.round(heading) % 360,
    speedKmh: speed === null ? null : Math.round(speed * 36) / 10,
    accuracyM: accuracy === null ? null : Math.round(accuracy),
    source: req.body?.source === 'demo' ? 'demo' : 'device',
  };
  if (!TRACKING_STATUSES.includes(job.status)) {
    return res.status(409).json({ error: 'Conflict', message: 'Location is shared only while the job is in progress.' });
  }
  const eta = await recordPosition(db, job, gps, job.status);
  const staff = await agencyStaffIds(db, job.agency.id);
  events.publish([job.customer.id, ...staff], 'tracking', {
    bookingId: job.id, lat, lng, heading: gps.heading, speedKmh: gps.speedKmh, accuracyM: gps.accuracyM, gpsSource: gps.source,
    etaMin: eta.etaMin, distanceKm: eta.distanceKm, source: eta.source, target: eta.target,
    // the road route only when it was recalculated (it does not change every 5 s)
    ...(eta.reused ? {} : { polyline: eta.polyline || null }),
    at: new Date().toISOString(),
  });
  const { reused, ...etaOut } = eta;
  return res.json({ ok: true, eta: etaOut, gps });
});

/** GET /api/bookings/:id/tracking  (C9) - customer, that agency's staff, the driver or admin */
router.get('/bookings/:id/tracking', authenticate, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });
  const booking = await findBooking('b.id = $1', [req.params.id]);
  if (!booking) return res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });
  const { role, id } = req.user;
  let allowed = role === 'admin' || (role === 'customer' && booking.customer.id === id)
    || (role === 'driver' && booking.assignment?.driver?.id === id);
  if (role === 'agency_staff') allowed = (await agencyStaffIds(db, booking.agency.id)).includes(id);
  if (!allowed) return res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });

  if (!booking.trackingActive) {
    return res.status(409).json({
      error: 'Conflict',
      code: booking.status === 'completed' ? 'completed' : 'not_started',
      status: booking.status,
      message: booking.status === 'completed'
        ? 'This move is completed, so live tracking has ended.'
        : 'Live tracking starts when the driver accepts the job and sets off.',
    });
  }
  return res.json({ tracking: await trackingView(booking) });
});

module.exports = router;
