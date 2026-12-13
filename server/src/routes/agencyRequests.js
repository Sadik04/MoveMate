// Sprint 3, agency side (PB-07): see incoming booking requests and accept or reject them.
const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
const { refund } = require('../services/paymentGateway');
const { findBooking, toBooking, BOOKING_SELECT, notify, taka } = require('../services/bookings');
const { UUID_RE } = require('../utils/estimateValidation');
const { myAgencyId } = require('../services/agency');

const router = express.Router();
const staffOnly = [authenticate, authorize('agency_staff')];

const VIEWS = {
  new: "b.agency_response = 'awaiting' AND b.status IN ('pending', 'confirmed')",
  accepted: "b.agency_response = 'accepted' AND b.status NOT IN ('cancelled')",
  declined: "b.agency_response = 'rejected'",
  // Sprint 4: accepted, settled bookings that still need a truck and driver (screen A3)
  to_assign: "b.agency_response = 'accepted' AND b.status = 'confirmed' AND (b.vehicle_id IS NULL OR b.driver_id IS NULL)",
  all: 'true',
};


/** GET /api/agency/requests?view=new|accepted|declined|all */
router.get('/agency/requests', staffOnly, async (req, res) => {
  const agencyId = await myAgencyId(req.user.id);
  if (!agencyId) return res.status(404).json({ error: 'Not Found', message: 'No agency linked to this account.' });
  const view = VIEWS[req.query.view] ? req.query.view : 'new';

  const [list, counts] = await Promise.all([
    db.query(`${BOOKING_SELECT} WHERE b.agency_id = $1 AND ${VIEWS[view]} ORDER BY b.created_at DESC LIMIT 100`, [agencyId]),
    db.query(
      `SELECT count(*) FILTER (WHERE ${VIEWS.new}) AS new,
              count(*) FILTER (WHERE ${VIEWS.accepted}) AS accepted,
              count(*) FILTER (WHERE ${VIEWS.declined}) AS declined,
              count(*) FILTER (WHERE ${VIEWS.to_assign}) AS to_assign,
              count(*) AS "all"
         FROM bookings b WHERE b.agency_id = $1`,
      [agencyId],
    ),
  ]);
  const c = counts.rows[0];
  res.json({
    view,
    counts: {
      new: Number(c.new), accepted: Number(c.accepted), declined: Number(c.declined),
      to_assign: Number(c.to_assign), all: Number(c.all),
    },
    requests: list.rows.map(toBooking),
    serverTime: new Date().toISOString(),
  });
});

async function loadForStaff(req, res) {
  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Not Found', message: 'Request not found.' });
    return null;
  }
  const agencyId = await myAgencyId(req.user.id);
  const booking = agencyId ? await findBooking('b.id = $1 AND b.agency_id = $2', [req.params.id, agencyId]) : null;
  if (!booking) {
    res.status(404).json({ error: 'Not Found', message: 'Request not found.' });
    return null;
  }
  if (booking.agencyResponse !== 'awaiting' || booking.status === 'cancelled') {
    res.status(409).json({ error: 'Conflict', message: `This request was already ${booking.agencyResponse === 'awaiting' ? 'cancelled' : booking.agencyResponse}.` });
    return null;
  }
  return booking;
}

/** POST /api/agency/requests/:id/accept */
router.post('/agency/requests/:id/accept', staffOnly, async (req, res) => {
  const booking = await loadForStaff(req, res);
  if (!booking) return undefined;
  await db.withTransaction(async (client) => {
    await client.query("UPDATE bookings SET agency_response = 'accepted', responded_at = now() WHERE id = $1", [booking.id]);
    await notify(
      client, [booking.customer.id],
      `${booking.agency.name} accepted ${booking.bookingNo}`,
      `Your move on ${booking.moveDate} at ${booking.moveTime} is accepted. A truck and driver will be assigned before moving day.`,
      booking.id,
    );
  });
  return res.json({ booking: await findBooking('b.id = $1', [booking.id]) });
});

/** POST /api/agency/requests/:id/reject   Body: { reason } */
router.post('/agency/requests/:id/reject', staffOnly, async (req, res) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 5 || reason.length > 300) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please give a reason (at least 5 characters).', fields: { reason: 'A reason is required.' } });
  }
  const booking = await loadForStaff(req, res);
  if (!booking) return undefined;

  let refunded = false;
  if (booking.payment && booking.payment.status === 'paid') {
    const r = await refund(booking.payment.transactionId);
    refunded = r.ok;
  }

  await db.withTransaction(async (client) => {
    await client.query(
      "UPDATE bookings SET agency_response = 'rejected', status = 'cancelled', cancel_reason = $2, responded_at = now() WHERE id = $1",
      [booking.id, reason],
    );
    if (refunded) await client.query("UPDATE payments SET status = 'refunded' WHERE id = $1", [booking.payment.id]);
    await notify(
      client, [booking.customer.id],
      `${booking.agency.name} declined ${booking.bookingNo}`,
      `Reason: ${reason}${refunded ? ` Your advance of ${taka(booking.payment.amount)} has been refunded.` : ''} You can book another mover from a new estimate.`,
      booking.id,
    );
  });
  return res.json({ booking: await findBooking('b.id = $1', [booking.id]) });
});

module.exports = router;
