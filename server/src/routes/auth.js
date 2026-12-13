const express = require('express');
const bcrypt = require('bcryptjs');
const { areaById } = require('../data/catalog');
const db = require('../db');
const { authenticate } = require('../middleware/auth');
const { rateLimit } = require('../middleware/rateLimit');
const { signToken } = require('../utils/tokens');
const { toPublicUser } = require('../utils/users');
const { validateRegister, validateLogin, hasErrors } = require('../utils/validation');

const router = express.Router();
const BCRYPT_ROUNDS = 12;
// Used when the account does not exist, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-1', BCRYPT_ROUNDS);
const authLimiter = rateLimit({ max: Number(process.env.AUTH_RATE_LIMIT) || 30 });

const USER_COLUMNS = 'id, full_name, email, phone, role, is_active, created_at';

/**
 * POST /api/auth/register
 * Body: { fullName, email, phone?, password, role?, licenseNo? (driver), agencyName? (agency_staff) }
 */
router.post('/register', authLimiter, async (req, res) => {
  const { errors, data } = validateRegister(req.body);
  if (hasErrors(errors)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please fix the highlighted fields.', fields: errors });
  }

  const existing = await db.query(
    'SELECT email, phone FROM users WHERE email = $1 OR ($2::varchar IS NOT NULL AND phone = $2::varchar)',
    [data.email, data.phone],
  );
  if (existing.rows.length > 0) {
    const fields = {};
    if (existing.rows.some((r) => r.email === data.email)) fields.email = 'This email is already registered.';
    if (data.phone && existing.rows.some((r) => r.phone === data.phone)) fields.phone = 'This phone number is already registered.';
    return res.status(409).json({ error: 'Conflict', message: 'An account with these details already exists.', fields });
  }

  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

  try {
    const user = await db.withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO users (full_name, email, phone, password_hash, role)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ${USER_COLUMNS}`,
        [data.fullName, data.email, data.phone, passwordHash, data.role],
      );
      const created = rows[0];

      if (data.role === 'driver') {
        await client.query('INSERT INTO drivers (user_id, license_no) VALUES ($1, $2)', [created.id, data.licenseNo]);
      }
      if (data.role === 'agency_staff') {
        const area = data.baseArea ? areaById.get(data.baseArea) : null;
        const agency = await client.query(
          `INSERT INTO agencies (name, phone, base_area, base_lat, base_lng, address)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [data.agencyName, data.phone, area?.id || null, area?.lat ?? null, area?.lng ?? null, area ? `${area.name}, Dhaka` : null],
        );
        await client.query(
          'INSERT INTO agency_staff (user_id, agency_id) VALUES ($1, $2)',
          [created.id, agency.rows[0].id],
        );
      }
      return created;
    });

    return res.status(201).json({ token: signToken(user), user: toPublicUser(user) });
  } catch (err) {
    if (err.code === '23505') { // unique_violation (e.g. same licence number, or a double click)
      return res.status(409).json({ error: 'Conflict', message: 'An account with these details already exists.' });
    }
    throw err;
  }
});

/**
 * POST /api/auth/login
 * Body: { identifier: email or phone, password }
 */
router.post('/login', authLimiter, async (req, res) => {
  const { errors, data } = validateLogin(req.body);
  if (hasErrors(errors)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please fix the highlighted fields.', fields: errors });
  }

  const column = data.lookup.field === 'email' ? 'email' : 'phone';
  const { rows } = await db.query(
    `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE ${column} = $1`,
    [data.lookup.value],
  );
  const user = rows[0];
  const passwordOk = await bcrypt.compare(data.password, user ? user.password_hash : DUMMY_HASH);

  if (!user || !passwordOk) {
    return res.status(401).json({ error: 'Unauthorized', message: 'Invalid email/phone or password.' });
  }
  if (!user.is_active) {
    return res.status(403).json({ error: 'Forbidden', message: 'This account has been suspended. Contact support.' });
  }

  await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  return res.json({ token: signToken(user), user: toPublicUser(user) });
});

/** GET /api/auth/me  - the logged-in user plus role details */
router.get('/me', authenticate, async (req, res) => {
  const user = toPublicUser(req.user);
  let profile = null;

  if (user.role === 'agency_staff') {
    const { rows } = await db.query(
      `SELECT a.id, a.name, a.verification_status, s.designation
         FROM agency_staff s JOIN agencies a ON a.id = s.agency_id
        WHERE s.user_id = $1`,
      [user.id],
    );
    if (rows[0]) {
      profile = { agencyId: rows[0].id, agencyName: rows[0].name, designation: rows[0].designation, verificationStatus: rows[0].verification_status };
    }
  } else if (user.role === 'driver') {
    const { rows } = await db.query(
      `SELECT d.license_no, d.verification_status, d.is_available, a.name AS agency_name
         FROM drivers d LEFT JOIN agencies a ON a.id = d.agency_id
        WHERE d.user_id = $1`,
      [user.id],
    );
    if (rows[0]) {
      profile = { licenseNo: rows[0].license_no, verificationStatus: rows[0].verification_status, isAvailable: rows[0].is_available, agencyName: rows[0].agency_name };
    }
  }

  res.json({ user, profile });
});

module.exports = router;
