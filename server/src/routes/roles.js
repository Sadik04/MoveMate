// Role home endpoints. Each one is protected by authorize(), so calling
// another role's endpoint returns 403 Forbidden (Sprint 1 acceptance criterion).

const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
const { BOOKING_SELECT, toBooking } = require('../services/bookings');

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
  res.json({
    screen: 'C3 Home',
    greeting: `Hi, ${req.user.full_name.split(' ')[0]}`,
    activeBookings: toInt(rows[0].active),
    totalBookings: toInt(rows[0].total),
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

  const [fleet, requests] = await Promise.all([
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
  ]);

  res.json({
    screen: 'A1 Agency Dashboard',
    agency: { id: agencyId, name: agency.rows[0].name, verificationStatus: agency.rows[0].verification_status },
    vehicles: { total: toInt(fleet.rows[0].total), available: toInt(fleet.rows[0].available) },
    requests: { pending: toInt(requests.rows[0].pending), active: toInt(requests.rows[0].active) },
  });
});

/** GET /api/driver/jobs  (screen D1) - jobs assigned to this driver */
router.get('/driver/jobs', only('driver'), async (req, res) => {
  const { rows } = await db.query(
    `${BOOKING_SELECT}
      WHERE b.driver_id = $1 AND b.status NOT IN ('completed', 'cancelled')
      ORDER BY b.move_date
      LIMIT 20`,
    [req.user.id],
  );
  res.json({
    screen: 'D1 Assigned Jobs',
    jobs: rows.map(toBooking).map((j) => ({
      id: j.id,
      bookingNo: j.bookingNo,
      pickup: j.pickup.address,
      dropoff: j.dropoff.address,
      moveDate: j.moveDate,
      moveTime: j.moveTime,
      status: j.status,
      loadM3: j.loadM3,
      crewSize: j.crewSize,
      vehiclePlate: j.assignment?.vehicle.plateNo,
      customer: j.customer,
    })),
  });
});

/** GET /api/admin/overview */
router.get('/admin/overview', only('admin'), async (req, res) => {
  const [roles, pending] = await Promise.all([
    db.query('SELECT role, count(*) AS n FROM users GROUP BY role'),
    db.query(
      `SELECT (SELECT count(*) FROM agencies WHERE verification_status = 'pending') AS agencies,
              (SELECT count(*) FROM drivers  WHERE verification_status = 'pending') AS drivers`,
    ),
  ]);
  const usersByRole = { customer: 0, agency_staff: 0, driver: 0, admin: 0 };
  for (const r of roles.rows) usersByRole[r.role] = toInt(r.n);

  res.json({
    screen: 'S1 Admin Overview',
    usersByRole,
    totalUsers: Object.values(usersByRole).reduce((a, b) => a + b, 0),
    pendingVerification: { agencies: toInt(pending.rows[0].agencies), drivers: toInt(pending.rows[0].drivers) },
  });
});

/** GET /api/admin/users?role=customer */
router.get('/admin/users', only('admin'), async (req, res) => {
  const role = ['customer', 'agency_staff', 'driver', 'admin'].includes(req.query.role) ? req.query.role : null;
  const { rows } = await db.query(
    `SELECT id, full_name, email, phone, role, is_active, created_at, last_login_at
       FROM users
      WHERE ($1::user_role IS NULL OR role = $1::user_role)
      ORDER BY created_at DESC
      LIMIT 100`,
    [role],
  );
  res.json({
    users: rows.map((u) => ({
      id: u.id, fullName: u.full_name, email: u.email, phone: u.phone, role: u.role,
      isActive: u.is_active, createdAt: u.created_at, lastLoginAt: u.last_login_at,
    })),
  });
});

module.exports = router;
