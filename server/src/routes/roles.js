// Role home endpoints. Each one is protected by authorize(), so calling
// another role's endpoint returns 403 Forbidden (Sprint 1 acceptance criterion).

const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
const { BOOKING_SELECT, toBooking } = require('../services/bookings');
const { agencyReadiness } = require('../services/agency');

const router = express.Router();

// Every route needs a logged-in user with one of the listed roles.
const only = (...roles) => [authenticate, authorize(...roles)];

const toInt = (v) => Number.parseInt(v, 10) || 0;

/** GET /api/customer/home */
router.get('/customer/home', only('customer'), async (req, res) => {
  const { rows } = await db.query(
    `SELECT count(*) FILTER (WHERE status NOT IN ('completed', 'cancelled')) AS active,
            count(*) AS total
       FROM bookings WHERE customer_id = $1`,
    [req.user.id],
  );
  // The booking to show on the home card: one on the road first, then the next move.
  const active = await db.query(
    `${BOOKING_SELECT}
      WHERE b.customer_id = $1 AND b.status NOT IN ('completed', 'cancelled') AND b.agency_response <> 'rejected'
      ORDER BY (b.status IN ('dispatched', 'arrived_at_pickup', 'in_transit')) DESC, b.move_date
      LIMIT 1`,
    [req.user.id],
  );
  res.json({
    screen: 'C3 Home',
    greeting: `Hi, ${req.user.full_name.split(' ')[0]}`,
    activeBookings: toInt(rows[0].active),
    totalBookings: toInt(rows[0].total),
    activeBooking: active.rows[0] ? toBooking(active.rows[0]) : null,
  });
});

/** GET /api/agency/dashboard */
router.get('/agency/dashboard', only('agency_staff'), async (req, res) => {
  const agency = await db.query(
    `SELECT a.id, a.name, a.verification_status
       FROM agency_staff s JOIN agencies a ON a.id = s.agency_id
      WHERE s.user_id = $1`,
    [req.user.id],
  );
  if (!agency.rows[0]) return res.status(404).json({ error: 'Not Found', message: 'No agency linked to this account.' });
  const agencyId = agency.rows[0].id;

  const [fleet, requests, revenue, live, recent] = await Promise.all([
    db.query(
      `SELECT count(*) AS total, count(*) FILTER (WHERE status = 'available') AS available
         FROM vehicles WHERE agency_id = $1`,
      [agencyId],
    ),
    db.query(
      `SELECT count(*) FILTER (WHERE agency_response = 'awaiting' AND status IN ('pending', 'confirmed')) AS pending,
              count(*) FILTER (WHERE agency_response = 'accepted' AND status NOT IN ('cancelled', 'completed')) AS active
         FROM bookings WHERE agency_id = $1`,
      [agencyId],
    ),
    db.query(
      `SELECT COALESCE(sum(total_price) FILTER (WHERE total_price <> 'NaN'), 0) AS total,
              COALESCE(sum(total_price) FILTER (WHERE completed_at >= date_trunc('month', now()) AND total_price <> 'NaN'), 0) AS month,
              count(*) AS jobs
         FROM bookings WHERE agency_id = $1 AND status = 'completed'`,
      [agencyId],
    ),
    // Sprint 5: jobs on the road right now (updates live, screen A1)
    db.query(
      `${BOOKING_SELECT} WHERE b.agency_id = $1 AND b.status IN ('dispatched', 'arrived_at_pickup', 'in_transit')
        ORDER BY b.status_updated_at DESC NULLS LAST LIMIT 10`,
      [agencyId],
    ),
    db.query(`${BOOKING_SELECT} WHERE b.agency_id = $1 ORDER BY b.created_at DESC LIMIT 6`, [agencyId]),
  ]);

  res.json({
    screen: 'A1 Agency Dashboard',
    agency: { id: agencyId, name: agency.rows[0].name, verificationStatus: agency.rows[0].verification_status },
    vehicles: { total: toInt(fleet.rows[0].total), available: toInt(fleet.rows[0].available) },
    requests: { pending: toInt(requests.rows[0].pending), active: toInt(requests.rows[0].active) },
    revenue: { total: Number(revenue.rows[0].total), thisMonth: Number(revenue.rows[0].month), completedJobs: toInt(revenue.rows[0].jobs) },
    liveJobs: live.rows.map(toBooking),
    // Sprint 6: what is still missing before customers can find this agency
    readiness: await agencyReadiness(agencyId),
    recent: recent.rows.map(toBooking),
  });
});

// GET /api/driver/jobs moved to routes/driver.js in Sprint 5.

// Admin routes (S1–S4) live in routes/admin.js since Sprint 6.

module.exports = router;
