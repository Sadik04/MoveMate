// Sprint 6 (PB-15): Super Admin - overview (S1), verification (S2), users (S3), reports + CSV (S4).
const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
const { notify, agencyStaffIds, afterCommit } = require('../services/bookings');
const events = require('../services/events');
const uptime = require('../services/uptime');
const { readinessFrom, READINESS_COLUMNS } = require('../services/agency');
const { UUID_RE, todayInDhaka } = require('../utils/estimateValidation');

const router = express.Router();
const adminOnly = [authenticate, authorize('admin')];
const toInt = (v) => Number.parseInt(v, 10) || 0;
const DHAKA_DAY = "(b.created_at AT TIME ZONE 'Asia/Dhaka')::date";

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function audit(client, adminId, action, targetType, targetId, reason) {
  await client.query(
    'INSERT INTO admin_actions (admin_id, action, target_type, target_id, reason) VALUES ($1, $2, $3, $4, $5)',
    [adminId, action, targetType, targetId, reason || null],
  );
}

// ---------------------------------------------------------------- S1 Overview
/** GET /api/admin/overview - KPIs, 7-day bookings chart, users by role */
router.get('/admin/overview', adminOnly, async (req, res) => {
  const today = todayInDhaka();
  const from = addDays(today, -6);
  const [roles, pending, todayRow, trucks, perDay] = await Promise.all([
    db.query('SELECT role, count(*) AS n FROM users GROUP BY role'),
    db.query(
      `SELECT (SELECT count(*) FROM agencies WHERE verification_status = 'pending') AS agencies,
              (SELECT count(*) FROM drivers  WHERE verification_status = 'pending') AS drivers`,
    ),
    db.query(`SELECT count(*) AS n FROM bookings b WHERE ${DHAKA_DAY} = $1::date`, [today]),
    db.query(
      `SELECT count(DISTINCT vehicle_id) AS n FROM bookings
        WHERE status IN ('dispatched', 'arrived_at_pickup', 'in_transit') AND vehicle_id IS NOT NULL`,
    ),
    db.query(
      `SELECT to_char(${DHAKA_DAY}, 'YYYY-MM-DD') AS day, count(*) AS n
         FROM bookings b WHERE ${DHAKA_DAY} BETWEEN $1::date AND $2::date GROUP BY 1`,
      [from, today],
    ),
  ]);
  const usersByRole = { customer: 0, agency_staff: 0, driver: 0, admin: 0 };
  for (const r of roles.rows) usersByRole[r.role] = toInt(r.n);
  const counts = new Map(perDay.rows.map((r) => [r.day, toInt(r.n)]));
  res.json({
    screen: 'S1 Admin Overview',
    kpis: {
      bookingsToday: toInt(todayRow.rows[0].n),
      activeTrucks: toInt(trucks.rows[0].n),
      pendingVerifications: toInt(pending.rows[0].agencies) + toInt(pending.rows[0].drivers),
      uptime: uptime.status(),
    },
    last7Days: Array.from({ length: 7 }, (_, i) => { const day = addDays(from, i); return { date: day, bookings: counts.get(day) || 0 }; }),
    usersByRole,
    totalUsers: Object.values(usersByRole).reduce((a, b) => a + b, 0),
    pendingVerification: { agencies: toInt(pending.rows[0].agencies), drivers: toInt(pending.rows[0].drivers) },
  });
});

// ---------------------------------------------------------------- S2 Verification
const STATUSES = ['pending', 'verified', 'rejected'];

/** GET /api/admin/verifications?type=agency|driver&status=pending|verified|rejected|all */
router.get('/admin/verifications', adminOnly, async (req, res) => {
  const type = req.query.type === 'driver' ? 'driver' : 'agency';
  const status = STATUSES.includes(req.query.status) ? req.query.status : (req.query.status === 'all' ? null : 'pending');
  if (type === 'agency') {
    const { rows } = await db.query(
      `SELECT a.id, a.name, a.phone, a.address, a.service_areas, a.verified_at,
              a.rating, a.rating_count, a.created_at, ${READINESS_COLUMNS},
              (SELECT count(*) FROM vehicles v WHERE v.agency_id = a.id) AS vehicles,
              (SELECT u.full_name FROM agency_staff s JOIN users u ON u.id = s.user_id WHERE s.agency_id = a.id LIMIT 1) AS contact,
              COALESCE((SELECT json_agg(json_build_object('id', d.id, 'fileName', d.file_name, 'mimeType', d.mime_type, 'sizeBytes', d.size_bytes, 'uploadedAt', d.uploaded_at) ORDER BY d.uploaded_at DESC)
                          FROM agency_documents d WHERE d.agency_id = a.id), '[]') AS documents
         FROM agencies a
        WHERE ($1::verification_status IS NULL OR a.verification_status = $1::verification_status)
        ORDER BY a.verification_status = 'pending' DESC, a.created_at DESC LIMIT 100`,
      [status],
    );
    return res.json({
      type,
      items: rows.map((a) => ({
        id: a.id, name: a.name, phone: a.phone, address: a.address, serviceAreas: a.service_areas, contact: a.contact,
        status: a.verification_status, note: a.verification_note, verifiedAt: a.verified_at, createdAt: a.created_at,
        rating: Number(a.rating), ratingCount: a.rating_count, vehicles: toInt(a.vehicles),
        documents: typeof a.documents === 'string' ? JSON.parse(a.documents) : a.documents,
        readiness: readinessFrom(a),
      })),
    });
  }
  const { rows } = await db.query(
    `SELECT d.user_id, u.full_name, u.email, u.phone, u.created_at, d.license_no, d.verification_status, d.verification_note,
            d.verified_at, a.name AS agency_name
       FROM drivers d JOIN users u ON u.id = d.user_id LEFT JOIN agencies a ON a.id = d.agency_id
      WHERE ($1::verification_status IS NULL OR d.verification_status = $1::verification_status)
      ORDER BY d.verification_status = 'pending' DESC, u.created_at DESC LIMIT 100`,
    [status],
  );
  return res.json({
    type,
    items: rows.map((d) => ({
      id: d.user_id, name: d.full_name, email: d.email, phone: d.phone, licenseNo: d.license_no, agency: d.agency_name,
      status: d.verification_status, note: d.verification_note, verifiedAt: d.verified_at, createdAt: d.created_at,
    })),
  });
});

function decisionInput(req, res) {
  const decision = req.body?.decision;
  const reason = String(req.body?.reason || '').trim();
  if (!['approve', 'reject'].includes(decision)) {
    res.status(400).json({ error: 'Validation failed', message: 'decision must be approve or reject.', fields: { decision: 'Choose approve or reject.' } });
    return null;
  }
  if (decision === 'reject' && (reason.length < 5 || reason.length > 300)) {
    res.status(400).json({ error: 'Validation failed', message: 'Give a reason for the rejection (5–300 characters).', fields: { reason: 'Give a reason (at least 5 characters).' } });
    return null;
  }
  return { decision, reason, status: decision === 'approve' ? 'verified' : 'rejected' };
}

/** POST /api/admin/agencies/:id/verify  Body: { decision: approve | reject, reason } */
router.post('/admin/agencies/:id/verify', adminOnly, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'Agency not found.' });
  const input = decisionInput(req, res);
  if (!input) return undefined;
  const { rows } = await db.query('SELECT id, name FROM agencies WHERE id = $1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Not Found', message: 'Agency not found.' });
  const staff = await agencyStaffIds(db, req.params.id);
  await db.withTransaction(async (client) => {
    await client.query(
      `UPDATE agencies SET verification_status = $2::verification_status, verification_note = $3, verified_at = now(), verified_by = $4
        WHERE id = $1`,
      [req.params.id, input.status, input.decision === 'reject' ? input.reason : null, req.user.id],
    );
    await audit(client, req.user.id, `${input.decision}_agency`, 'agency', req.params.id, input.reason);
    await notify(client, staff,
      input.decision === 'approve' ? 'Your agency is verified' : 'Agency verification rejected',
      input.decision === 'approve'
        ? `${rows[0].name} is now verified and appears in customer matching.`
        : `${rows[0].name} was not verified: "${input.reason}". Update your profile or documents and contact support.`,
      null);
  });
  // Matching reads verification_status on every search, so the change applies to the very next customer.
  return res.json({ id: req.params.id, status: input.status });
});

/** POST /api/admin/drivers/:id/verify  Body: { decision, reason } */
router.post('/admin/drivers/:id/verify', adminOnly, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'Driver not found.' });
  const input = decisionInput(req, res);
  if (!input) return undefined;
  const { rows } = await db.query('SELECT d.user_id, d.agency_id, u.full_name FROM drivers d JOIN users u ON u.id = d.user_id WHERE d.user_id = $1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Not Found', message: 'Driver not found.' });
  const staff = rows[0].agency_id ? await agencyStaffIds(db, rows[0].agency_id) : [];
  await db.withTransaction(async (client) => {
    await client.query(
      `UPDATE drivers SET verification_status = $2::verification_status, verification_note = $3, verified_at = now(), verified_by = $4
        WHERE user_id = $1`,
      [req.params.id, input.status, input.decision === 'reject' ? input.reason : null, req.user.id],
    );
    await audit(client, req.user.id, `${input.decision}_driver`, 'driver', req.params.id, input.reason);
    const title = input.decision === 'approve' ? 'Driver licence verified' : 'Driver verification rejected';
    const message = input.decision === 'approve'
      ? `${rows[0].full_name} can now be assigned to jobs.`
      : `${rows[0].full_name} was not verified: "${input.reason}".`;
    await notify(client, [req.params.id, ...staff], title, message, null);
  });
  return res.json({ id: req.params.id, status: input.status });
});

// ---------------------------------------------------------------- S3 Users
/** GET /api/admin/users?q=&role=&status=active|suspended */
router.get('/admin/users', adminOnly, async (req, res) => {
  const role = ['customer', 'agency_staff', 'driver', 'admin'].includes(req.query.role) ? req.query.role : null;
  const status = ['active', 'suspended'].includes(req.query.status) ? req.query.status : null;
  const q = String(req.query.q || '').trim().slice(0, 80);
  const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const { rows } = await db.query(
    `SELECT id, full_name, email, phone, role, is_active, created_at, last_login_at, suspended_reason, suspended_at,
            count(*) OVER () AS total
       FROM users
      WHERE ($1::user_role IS NULL OR role = $1::user_role)
        AND ($2::text IS NULL OR is_active = ($2::text = 'active'))
        AND ($3::text IS NULL OR full_name ILIKE $3::text OR email ILIKE $3::text OR phone ILIKE $3::text)
      ORDER BY created_at DESC
      LIMIT 100`,
    [role, status, like],
  );
  res.json({
    total: rows[0] ? toInt(rows[0].total) : 0,
    users: rows.map((u) => ({
      id: u.id, fullName: u.full_name, email: u.email, phone: u.phone, role: u.role,
      isActive: u.is_active, createdAt: u.created_at, lastLoginAt: u.last_login_at,
      suspendedReason: u.suspended_reason, suspendedAt: u.suspended_at,
    })),
  });
});

/** PATCH /api/admin/users/:id  Body: { active: true | false, reason } - suspend or reactivate */
router.patch('/admin/users/:id', adminOnly, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
  const active = req.body?.active;
  const reason = String(req.body?.reason || '').trim();
  if (typeof active !== 'boolean') {
    return res.status(400).json({ error: 'Validation failed', message: 'active must be true or false.', fields: { active: 'Required' } });
  }
  if (!active && (reason.length < 5 || reason.length > 300)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Give a reason for the suspension (5–300 characters).', fields: { reason: 'Give a reason (at least 5 characters).' } });
  }
  if (req.params.id === req.user.id) {
    return res.status(400).json({ error: 'Validation failed', message: 'You cannot suspend your own account.' });
  }
  const { rows } = await db.query('SELECT id, full_name, role, is_active FROM users WHERE id = $1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Not Found', message: 'User not found.' });
  await db.withTransaction(async (client) => {
    await client.query(
      `UPDATE users SET is_active = $2, suspended_reason = CASE WHEN $2 THEN NULL ELSE $3 END,
              suspended_at = CASE WHEN $2 THEN NULL ELSE now() END, updated_at = now()
        WHERE id = $1`,
      [req.params.id, active, reason || null],
    );
    await audit(client, req.user.id, active ? 'reactivate_user' : 'suspend_user', 'user', req.params.id, reason);
    if (active) await notify(client, [req.params.id], 'Account reactivated', 'Your MoveMate account is active again.', null);
    // A suspended user is logged out everywhere: every request checks is_active, and live connections close now.
    else afterCommit(client, () => events.disconnect(req.params.id));
  });
  return res.json({ id: req.params.id, isActive: active });
});

// ---------------------------------------------------------------- S4 Reports
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function range(req, res) {
  const today = todayInDhaka();
  const to = req.query.to || today;
  const from = req.query.from || addDays(to, -29);
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) {
    res.status(400).json({ error: 'Validation failed', message: 'Dates must look like 2026-12-01.', fields: { from: 'Invalid', to: 'Invalid' } });
    return null;
  }
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  if (days < 1 || days > 366) {
    res.status(400).json({ error: 'Validation failed', message: 'Choose a range of 1 to 366 days with "from" before "to".', fields: { from: 'Invalid range' } });
    return null;
  }
  return { from, to, days };
}

/** GET /api/admin/reports?from=YYYY-MM-DD&to=YYYY-MM-DD (default: last 30 days) */
router.get('/admin/reports', adminOnly, async (req, res) => {
  const r = range(req, res);
  if (!r) return undefined;
  const [perDay, totals, top] = await Promise.all([
    db.query(
      `SELECT to_char(${DHAKA_DAY}, 'YYYY-MM-DD') AS day, count(*) AS total,
              count(*) FILTER (WHERE b.status = 'completed') AS completed,
              count(*) FILTER (WHERE b.status = 'cancelled') AS cancelled
         FROM bookings b WHERE ${DHAKA_DAY} BETWEEN $1::date AND $2::date GROUP BY 1`,
      [r.from, r.to],
    ),
    db.query(
      `SELECT count(*) AS total,
              count(*) FILTER (WHERE b.status = 'completed') AS completed,
              count(*) FILTER (WHERE b.status = 'cancelled') AS cancelled,
              COALESCE(sum(b.total_price) FILTER (WHERE b.status = 'completed' AND b.total_price <> 'NaN'), 0) AS revenue
         FROM bookings b WHERE ${DHAKA_DAY} BETWEEN $1::date AND $2::date`,
      [r.from, r.to],
    ),
    db.query(
      `SELECT a.id, a.name, a.rating, a.rating_count, count(b.id) AS bookings,
              count(b.id) FILTER (WHERE b.status = 'completed') AS completed,
              COALESCE(sum(b.total_price) FILTER (WHERE b.status = 'completed' AND b.total_price <> 'NaN'), 0) AS revenue
         FROM agencies a JOIN bookings b ON b.agency_id = a.id AND ${DHAKA_DAY} BETWEEN $1::date AND $2::date
        GROUP BY a.id ORDER BY completed DESC, bookings DESC, a.rating DESC LIMIT 5`,
      [r.from, r.to],
    ),
  ]);
  const byDay = new Map(perDay.rows.map((d) => [d.day, d]));
  const t = totals.rows[0];
  const completed = toInt(t.completed);
  const cancelled = toInt(t.cancelled);
  res.json({
    range: r,
    bookingsPerDay: Array.from({ length: r.days }, (_, i) => {
      const day = addDays(r.from, i);
      const d = byDay.get(day);
      return { date: day, total: toInt(d?.total), completed: toInt(d?.completed), cancelled: toInt(d?.cancelled) };
    }),
    totals: {
      bookings: toInt(t.total), completed, cancelled, open: toInt(t.total) - completed - cancelled,
      revenue: Number(t.revenue),
      // Completion rate = completed ÷ finished bookings (completed + cancelled). Open bookings are not counted yet.
      completionRate: completed + cancelled ? Math.round((completed / (completed + cancelled)) * 1000) / 10 : null,
    },
    topAgencies: top.rows.map((a) => ({
      id: a.id, name: a.name, bookings: toInt(a.bookings), completed: toInt(a.completed),
      revenue: Number(a.revenue), rating: Number(a.rating), ratingCount: a.rating_count,
    })),
  });
});

/** Stops spreadsheet formulas sneaking in through names (CSV injection) and quotes the value. */
function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** GET /api/admin/reports.csv?from&to - one row per booking, opens in Excel / Google Sheets */
router.get('/admin/reports.csv', adminOnly, async (req, res) => {
  const r = range(req, res);
  if (!r) return undefined;
  const { rows } = await db.query(
    `SELECT 'MM-' || b.booking_no AS booking_no, to_char(b.created_at AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM-DD HH24:MI') AS created,
            to_char(b.move_date, 'YYYY-MM-DD') AS move_date, b.status, u.full_name AS customer, a.name AS agency,
            b.total_price, COALESCE((SELECT sum(amount) FROM payments p WHERE p.booking_id = b.id AND p.status = 'paid'), 0) AS paid,
            rv.rating
       FROM bookings b JOIN users u ON u.id = b.customer_id JOIN agencies a ON a.id = b.agency_id
       LEFT JOIN reviews rv ON rv.booking_id = b.id
      WHERE ${DHAKA_DAY} BETWEEN $1::date AND $2::date
      ORDER BY b.created_at`,
    [r.from, r.to],
  );
  const header = ['Booking', 'Created (Dhaka)', 'Move date', 'Status', 'Customer', 'Agency', 'Total (BDT)', 'Paid online (BDT)', 'Rating'];
  const lines = [header, ...rows.map((b) => [
    b.booking_no, b.created, b.move_date, b.status, b.customer, b.agency, Number(b.total_price), Number(b.paid), b.rating ?? '',
  ])].map((row) => row.map(csvCell).join(','));
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="movemate-bookings-${r.from}-to-${r.to}.csv"`,
  });
  // The BOM makes Excel read the file as UTF-8.
  return res.send(`﻿${lines.join('\r\n')}\r\n`);
});

router.csvCell = csvCell; // exported for tests
module.exports = router;
