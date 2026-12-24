// Sprint 3, customer side: book a move (PB-05) and pay the advance (PB-06).
const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
const { areaById } = require('../data/catalog');
const { recommendAgencies } = require('../services/matching');
const { charge, validatePaymentDetails } = require('../services/paymentGateway');
const { findBooking, notify, agencyStaffIds, taka, ADVANCE_RATE } = require('../services/bookings');
const { validateBooking, TIME_SLOTS } = require('../utils/bookingValidation');
const { UUID_RE } = require('../utils/estimateValidation');
const { hasErrors } = require('../utils/validation');

const router = express.Router();
const customerOnly = [authenticate, authorize('customer')];
const roundTo = (n, step) => Math.round(n / step) * step;

/** GET /api/bookings/time-slots */
router.get('/bookings/time-slots', (req, res) => res.json({ timeSlots: TIME_SLOTS }));

/**
 * POST /api/bookings  (customer)
 * Body: { estimateId, agencyId, moveDate: 'YYYY-MM-DD', moveTime: 'HH:MM', pickupAddress, dropoffAddress, contactPhone, notes? }
 */
router.post('/bookings', customerOnly, async (req, res) => {
  const { fields, data } = validateBooking(req.body);
  if (hasErrors(fields)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please fill in all the required details.', fields });
  }

  const est = await db.query('SELECT * FROM estimates WHERE id = $1', [data.estimateId]);
  const estimate = est.rows[0];
  if (!estimate) return res.status(404).json({ error: 'Not Found', message: 'Estimate not found. Please get a new estimate.' });
  if (estimate.customer_id && estimate.customer_id !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden', message: 'This estimate belongs to another account.' });
  }

  // Price and availability are worked out again on the server, never taken from the app.
  const pickup = areaById.get(estimate.pickup_area);
  const match = await recommendAgencies(
    {
      loadM3: Number(estimate.load_m3), vehicleCount: estimate.vehicle_count,
      priceMin: Number(estimate.price_min), priceMax: Number(estimate.price_max),
      pickup: { lat: pickup.lat, lng: pickup.lng },
    },
    data.moveDate,
  );
  const agency = match.agencies.find((a) => a.id === data.agencyId);
  if (!agency) {
    return res.status(409).json({
      error: 'Conflict',
      message: 'This mover is no longer available on that date. Please choose another mover or date.',
    });
  }

  const total = agency.price;
  if (!Number.isFinite(total) || total <= 0) {
    return res.status(409).json({ error: 'Conflict', message: 'The price for this move could not be worked out. Please get a new estimate.' });
  }
  const advance = roundTo(total * ADVANCE_RATE, 10);
  const moveAt = `${data.moveDate}T${data.moveTime}:00+06:00`;

  const bookingId = await db.withTransaction(async (client) => {
    if (!estimate.customer_id) {
      await client.query('UPDATE estimates SET customer_id = $1 WHERE id = $2', [req.user.id, estimate.id]);
    }
    const { rows } = await client.query(
      `INSERT INTO bookings (customer_id, agency_id, estimate_id, pickup_address, dropoff_address, move_date,
                             contact_phone, status, total_price, advance_amount, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8, $9, $10)
       RETURNING id, booking_no`,
      [req.user.id, agency.id, estimate.id, data.pickupAddress, data.dropoffAddress, moveAt,
        data.contactPhone, total, advance, data.notes],
    );
    const created = rows[0];
    await client.query(
      `INSERT INTO move_details (booking_id, home_type, floor, has_lift, heavy_items, estimated_load_m3)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [created.id, estimate.home_type, estimate.pickup_floor, estimate.pickup_has_lift, estimate.heavy_items, estimate.load_m3],
    );
    await notify(
      client, await agencyStaffIds(client, agency.id),
      `New booking request MM-${created.booking_no}`,
      `${req.user.full_name} wants to move on ${data.moveDate} at ${data.moveTime} (${taka(total)}).`,
      created.id,
    );
    return created.id;
  });

  const booking = await findBooking('b.id = $1', [bookingId]);
  return res.status(201).json({ booking });
});

/** GET /api/bookings  (customer) - "My Bookings" */
router.get('/bookings', customerOnly, async (req, res) => {
  const { rows } = await db.query('SELECT id FROM bookings WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 50', [req.user.id]);
  const bookings = [];
  for (const r of rows) bookings.push(await findBooking('b.id = $1', [r.id]));
  res.json({ bookings });
});

/** GET /api/bookings/:id  (the customer who booked, staff of that agency, or admin) */
router.get('/bookings/:id', authenticate, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });
  const booking = await findBooking('b.id = $1', [req.params.id]);
  if (!booking) return res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });

  let allowed = req.user.role === 'admin' || booking.customer.id === req.user.id;
  if (!allowed && req.user.role === 'agency_staff') {
    const staff = await db.query('SELECT 1 FROM agency_staff WHERE user_id = $1 AND agency_id = $2', [req.user.id, booking.agency.id]);
    allowed = staff.rows.length > 0;
  }
  if (!allowed) return res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });
  return res.json({ booking });
});

/**
 * POST /api/bookings/:id/pay  (customer)
 * Body: { method: 'bkash' | 'nagad', walletNumber, pin }
 *    or { method: 'card', cardNumber, expiry: 'MM/YY', cvc }
 *    or { method: 'cash_on_delivery' }
 */
router.post('/bookings/:id/pay', customerOnly, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });
  const booking = await findBooking('b.id = $1 AND b.customer_id = $2', [req.params.id, req.user.id]);
  if (!booking) return res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });
  if (booking.stage !== 'awaiting_payment') {
    return res.status(409).json({ error: 'Conflict', message: 'This booking does not need a payment.' });
  }

  const method = req.body?.method;
  const staff = await agencyStaffIds(db, booking.agency.id);

  if (method === 'cash_on_delivery') {
    await db.withTransaction(async (client) => {
      await client.query(
        "INSERT INTO payments (booking_id, amount, method, status) VALUES ($1, $2, 'cash_on_delivery', 'pending')",
        [booking.id, booking.totalPrice],
      );
      await client.query("UPDATE bookings SET status = 'confirmed', payment_option = 'cash_on_delivery' WHERE id = $1", [booking.id]);
      await notify(client, staff, `Booking ${booking.bookingNo} confirmed`, `Customer will pay ${taka(booking.totalPrice)} in cash on moving day.`, booking.id);
    });
    return res.json({ booking: await findBooking('b.id = $1', [booking.id]) });
  }

  const { fields, clean } = validatePaymentDetails(method, req.body);
  if (hasErrors(fields)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please check the payment details.', fields });
  }

  const result = await charge({ method, amount: booking.advanceAmount, clean });

  await db.withTransaction(async (client) => {
    await client.query(
      `INSERT INTO payments (booking_id, amount, method, status, transaction_id, card_last4, failure_reason, paid_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [booking.id, booking.advanceAmount, method, result.ok ? 'paid' : 'failed', result.transactionId,
        result.cardLast4 || null, result.ok ? null : result.reason, result.ok ? new Date().toISOString() : null],
    );
    if (result.ok) {
      await client.query("UPDATE bookings SET status = 'confirmed', payment_option = 'online' WHERE id = $1", [booking.id]);
      await notify(client, staff, `Advance paid for ${booking.bookingNo}`, `${taka(booking.advanceAmount)} received by ${method}.`, booking.id);
    }
  });

  const updated = await findBooking('b.id = $1', [booking.id]);
  if (!result.ok) {
    // Booking stays pending; the customer can try again or pick cash on delivery.
    return res.status(402).json({ error: 'Payment failed', message: result.reason, booking: updated });
  }
  return res.json({ booking: updated });
});

module.exports = router;
