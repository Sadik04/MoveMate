// Sprint 4 (PB-09): nearest vehicle allocation (screen A3).
// Ranks the agency's suitable trucks by live-traffic ETA and distance to the pickup point,
// then assigns a truck and driver and notifies the driver (and the customer).
const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
const { requireAgency } = require('../services/agency');
const { getRoute } = require('../services/distance');
const { findBooking, notify, publishBookingChange, agencyStaffIds } = require('../services/bookings');
const { areaById, VEHICLES } = require('../data/catalog');
const { UUID_RE } = require('../utils/estimateValidation');

const router = express.Router();
const staff = [authenticate, authorize('agency_staff'), requireAgency];
const LABELS = Object.fromEntries(VEHICLES.map((v) => [v.type, v.label]));

/** Loads a booking of this agency that is ready for a truck. Sends the error itself and returns null if not. */
async function loadAssignable(req, res) {
  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });
    return null;
  }
  const booking = await findBooking('b.id = $1 AND b.agency_id = $2', [req.params.id, req.agencyId]);
  if (!booking) {
    res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });
    return null;
  }
  if (booking.agencyResponse !== 'accepted' || booking.status !== 'confirmed') {
    res.status(409).json({
      error: 'Conflict',
      message: booking.agencyResponse !== 'accepted'
        ? 'Accept the request before assigning a truck.'
        : 'This booking is not confirmed yet (waiting for the customer’s payment).',
    });
    return null;
  }
  return booking;
}

/** Vehicles of the agency with their suitability for this booking. */
async function rankVehicles(agencyId, booking) {
  const neededCapacity = booking.loadM3 / (booking.vehicle?.count || 1);
  const { rows } = await db.query(
    `SELECT v.*, a.base_lat, a.base_lng,
            EXISTS (
              SELECT 1 FROM bookings o
               WHERE o.vehicle_id = v.id AND o.id <> $2
                 AND o.move_date::date = $3::date
                 AND o.status NOT IN ('cancelled', 'completed')
            ) AS busy
       FROM vehicles v JOIN agencies a ON a.id = v.agency_id
      WHERE v.agency_id = $1`,
    [agencyId, booking.id, booking.moveDate],
  );

  const pickupArea = areaById.get(booking.pickup.area);
  const hidden = { tooSmall: 0, maintenance: 0, busy: 0 };
  const suitable = [];
  for (const v of rows) {
    if (Number(v.capacity_m3) < neededCapacity) { hidden.tooSmall += 1; continue; }
    if (v.status === 'maintenance') { hidden.maintenance += 1; continue; }
    if (v.busy) { hidden.busy += 1; continue; }
    suitable.push(v);
  }

  const ranked = await Promise.all(suitable.map(async (v) => {
    const from = v.current_lat !== null
      ? { lat: Number(v.current_lat), lng: Number(v.current_lng) }
      : { lat: Number(v.base_lat), lng: Number(v.base_lng) };
    const route = await getRoute(from, { lat: pickupArea.lat, lng: pickupArea.lng });
    return {
      id: v.id,
      plateNo: v.plate_no,
      type: v.type,
      label: LABELS[v.type],
      capacityM3: Number(v.capacity_m3),
      status: v.status,
      distanceKm: route.distanceKm,
      etaMin: route.durationMin,
      source: route.source, // 'google' (live traffic) or 'estimated'
      gpsUpdatedAt: v.location_updated_at,
    };
  }));
  ranked.sort((a, b) => a.etaMin - b.etaMin || a.distanceKm - b.distanceKm);
  ranked.forEach((v, i) => { v.nearest = i === 0; });
  return { neededCapacity: Math.round(neededCapacity * 10) / 10, vehicles: ranked, hidden };
}

async function driversFor(agencyId, booking) {
  const { rows } = await db.query(
    `SELECT d.user_id, u.full_name, u.phone, d.license_no, d.is_available, d.verification_status,
            EXISTS (
              SELECT 1 FROM bookings o
               WHERE o.driver_id = d.user_id AND o.id <> $2
                 AND o.move_date::date = $3::date
                 AND o.status NOT IN ('cancelled', 'completed')
            ) AS busy
       FROM drivers d JOIN users u ON u.id = d.user_id
      WHERE d.agency_id = $1 AND u.is_active
      ORDER BY d.verification_status <> 'verified', busy, u.full_name`,
    [agencyId, booking.id, booking.moveDate],
  );
  return rows.map((d) => ({
    id: d.user_id, name: d.full_name, phone: d.phone, licenseNo: d.license_no,
    verified: d.verification_status === 'verified', busy: d.busy,
  }));
}

/** GET /api/agency/requests/:id/allocation */
router.get('/agency/requests/:id/allocation', staff, async (req, res) => {
  const booking = await loadAssignable(req, res);
  if (!booking) return undefined;
  const [ranking, drivers] = await Promise.all([rankVehicles(req.agencyId, booking), driversFor(req.agencyId, booking)]);
  return res.json({ booking, ...ranking, drivers });
});

/** POST /api/agency/requests/:id/assign  Body: { vehicleId, driverId } */
router.post('/agency/requests/:id/assign', staff, async (req, res) => {
  const booking = await loadAssignable(req, res);
  if (!booking) return undefined;
  const { vehicleId, driverId } = req.body || {};
  const fields = {};
  if (!UUID_RE.test(String(vehicleId || ''))) fields.vehicleId = 'Choose a vehicle.';
  if (!UUID_RE.test(String(driverId || ''))) fields.driverId = 'Choose a driver.';
  if (Object.keys(fields).length) return res.status(400).json({ error: 'Validation failed', message: 'Choose a vehicle and a driver.', fields });

  const [ranking, drivers] = await Promise.all([rankVehicles(req.agencyId, booking), driversFor(req.agencyId, booking)]);
  const vehicle = ranking.vehicles.find((v) => v.id === vehicleId);
  if (!vehicle) {
    return res.status(409).json({ error: 'Conflict', message: 'That vehicle is not suitable or not free for this move (too small, in maintenance, or already booked that day).' });
  }
  const driver = drivers.find((d) => d.id === driverId);
  if (!driver) return res.status(409).json({ error: 'Conflict', message: 'That driver does not work for your agency.' });
  if (!driver.verified) return res.status(409).json({ error: 'Conflict', message: `${driver.name} is not verified by MoveMate yet, so cannot be assigned.` });
  if (driver.busy) return res.status(409).json({ error: 'Conflict', message: `${driver.name} already has a job that day.` });

  const previousDriverId = booking.assignment?.driver?.id;
  const staffIds = await agencyStaffIds(db, req.agencyId);
  await db.withTransaction(async (client) => {
    await client.query(
      `UPDATE bookings SET vehicle_id = $2, driver_id = $3, assigned_at = now(),
              driver_response = 'awaiting', driver_reject_reason = NULL, driver_responded_at = NULL
        WHERE id = $1`,
      [booking.id, vehicle.id, driver.id],
    );
    await notify(
      client, [driver.id],
      `New job ${booking.bookingNo}`,
      `Please accept or reject. ${booking.moveDate} at ${booking.moveTime}: ${booking.pickup.address} → ${booking.dropoff.address}. Truck ${vehicle.plateNo}, ${booking.crewSize} packers. Customer: ${booking.customer.phone}.`,
      booking.id,
    );
    if (previousDriverId && previousDriverId !== driver.id) {
      await notify(client, [previousDriverId], `Job ${booking.bookingNo} reassigned`, 'This job was given to another driver.', booking.id);
    }
    await notify(
      client, [booking.customer.id],
      `Truck assigned for ${booking.bookingNo}`,
      `${vehicle.label} ${vehicle.plateNo} with driver ${driver.name} (${driver.phone}) will come on ${booking.moveDate} at ${booking.moveTime}.`,
      booking.id,
    );
    publishBookingChange(client, booking, staffIds, { alsoNotify: [driver.id] });
  });

  return res.json({ booking: await findBooking('b.id = $1', [booking.id]) });
});

module.exports = router;
