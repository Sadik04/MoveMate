const express = require('express');
const bcrypt = require('bcryptjs');
const { areaById } = require('../data/catalog');
const db = require('../db');
const { authenticate } = require('../middleware/auth');
const { rateLimit } = require('../middleware/rateLimit');
const { signToken } = require('../utils/tokens');
const { toPublicUser } = require('../utils/users');
const {
  validateRegister, validateLogin, validateEmailCode, validateProfile, validateResetPassword, hasErrors,
} = require('../utils/validation');
const verification = require('../services/emailVerification');

const router = express.Router();
const BCRYPT_ROUNDS = 12;
// Used when the account does not exist, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-1', BCRYPT_ROUNDS);
const authLimiter = rateLimit({ max: Number(process.env.AUTH_RATE_LIMIT) || 30 });

const USER_COLUMNS = 'id, full_name, email, phone, role, is_active, email_verified, created_at';

/** Extra fields for the app when the email still has to be verified (devCode only on a laptop / in tests). */
function codeInfo(issued) {
  return { retryAfter: issued.retryAfter, ...(issued.devCode ? { devCode: issued.devCode } : {}) };
}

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
        `INSERT INTO users (full_name, email, phone, password_hash, role, email_verified)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${USER_COLUMNS}`,
        [data.fullName, data.email, data.phone, passwordHash, data.role, !verification.isEnabled()],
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

    if (user.email_verified) {
      // Email verification is off (deployed without email settings): log in straight away as before.
      return res.status(201).json({ token: signToken(user), user: toPublicUser(user) });
    }
    // No token yet: the account works once the code from the email is entered (POST /verify-email).
    const issued = await verification.issueCode(user, { force: true });
    return res.status(201).json({
      needsVerification: true,
      email: user.email,
      user: toPublicUser(user),
      message: issued.sent
        ? `We sent a 6-digit code to ${user.email}. Enter it to finish creating your account.`
        : 'Your account was created, but we could not send the code. Tap "Send a new code".',
      ...codeInfo(issued),
    });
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
  if (!user.email_verified && verification.isEnabled()) {
    // Right password, but the email was never confirmed: send a code (at most one a minute) and ask for it.
    const issued = await verification.issueCode(user);
    return res.status(403).json({
      error: 'EmailNotVerified',
      code: 'EMAIL_NOT_VERIFIED',
      email: user.email,
      message: issued.sent
        ? `Please verify your email first. We sent a 6-digit code to ${user.email}.`
        : `Please verify your email first. Enter the code we emailed to ${user.email}.`,
      ...codeInfo(issued),
    });
  }

  await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  return res.json({ token: signToken(user), user: toPublicUser(user) });
});

/**
 * POST /api/auth/verify-email
 * Body: { email, code }  ->  { token, user } when the code is right (the user is logged in).
 */
router.post('/verify-email', authLimiter, async (req, res) => {
  const { errors, data } = validateEmailCode(req.body);
  if (hasErrors(errors)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please fix the highlighted fields.', fields: errors });
  }
  const { rows } = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [data.email]);
  const user = rows[0];
  if (user && user.email_verified) {
    return res.status(409).json({ error: 'Conflict', message: 'This email is already verified. Please log in.' });
  }
  const result = user
    ? await verification.checkCode(user.id, data.code)
    : { ok: false, reason: 'expired' }; // unknown email: same answer as an old code
  if (!result.ok) {
    if (result.reason === 'wrong') {
      const tries = result.attemptsLeft === 1 ? '1 try' : `${result.attemptsLeft} tries`;
      return res.status(400).json({
        error: 'WrongCode', code: 'WRONG_CODE', attemptsLeft: result.attemptsLeft,
        message: `That code is not right. ${tries} left.`, fields: { code: 'Check the code in the email.' },
      });
    }
    if (result.reason === 'tooMany') {
      return res.status(429).json({ error: 'TooManyTries', code: 'TOO_MANY_TRIES', message: 'Too many wrong tries. Tap "Send a new code".' });
    }
    return res.status(400).json({ error: 'CodeExpired', code: 'CODE_EXPIRED', message: 'This code has expired. Tap "Send a new code".' });
  }
  if (!user.is_active) {
    return res.status(403).json({ error: 'Forbidden', message: 'This account has been suspended. Contact support.' });
  }
  await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  return res.json({ token: signToken(user), user: toPublicUser({ ...user, email_verified: true }) });
});

/**
 * POST /api/auth/resend-code
 * Body: { email }  ->  sends a new code (at most one a minute).
 */
router.post('/resend-code', authLimiter, async (req, res) => {
  const { errors, data } = validateEmailCode(req.body, { withCode: false });
  if (hasErrors(errors)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please fix the highlighted fields.', fields: errors });
  }
  const { rows } = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [data.email]);
  const user = rows[0];
  if (!user || user.email_verified || !verification.isEnabled()) {
    // Same answer whether or not the account exists.
    return res.json({ message: 'If this email needs a code, a new one is on its way.', retryAfter: verification.RESEND_SECONDS });
  }
  const issued = await verification.issueCode(user);
  if (!issued.sent && issued.retryAfter > 0) {
    return res.status(429).json({
      error: 'TooSoon', code: 'TOO_SOON', retryAfter: issued.retryAfter,
      message: `Please wait ${issued.retryAfter} seconds before asking for a new code.`,
    });
  }
  if (!issued.sent) {
    return res.status(502).json({ error: 'EmailFailed', message: 'We could not send the email right now. Please try again in a minute.' });
  }
  return res.json({ message: `We sent a new code to ${user.email}.`, ...codeInfo(issued) });
});

/** Same answers for wrong, used-up and expired codes, for sign-up and password reset. */
function codeError(res, result) {
  if (result.reason === 'wrong') {
    const tries = result.attemptsLeft === 1 ? '1 try' : `${result.attemptsLeft} tries`;
    return res.status(400).json({
      error: 'WrongCode', code: 'WRONG_CODE', attemptsLeft: result.attemptsLeft,
      message: `That code is not right. ${tries} left.`, fields: { code: 'Check the code in the email.' },
    });
  }
  if (result.reason === 'tooMany') {
    return res.status(429).json({ error: 'TooManyTries', code: 'TOO_MANY_TRIES', message: 'Too many wrong tries. Tap "Send a new code".' });
  }
  return res.status(400).json({ error: 'CodeExpired', code: 'CODE_EXPIRED', message: 'This code has expired. Tap "Send a new code".' });
}

const RESET_SENT = 'If an account exists for this email, we sent a 6-digit code to it. Check your inbox (and Spam).';

/**
 * POST /api/auth/forgot-password   (release 1.3)
 * Body: { email }  ->  emails a 6-digit reset code (at most one a minute).
 * The answer is the same whether or not the account exists.
 */
router.post('/forgot-password', authLimiter, async (req, res) => {
  const { errors, data } = validateEmailCode(req.body, { withCode: false });
  if (hasErrors(errors)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please fix the highlighted fields.', fields: errors });
  }
  if (!verification.isEnabled()) {
    return res.status(503).json({ error: 'Unavailable', message: 'Password reset by email is not set up on this server yet. Please contact the MoveMate team.' });
  }
  const { rows } = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [data.email]);
  const user = rows[0];
  if (!user || !user.is_active) {
    return res.json({ message: RESET_SENT, email: data.email, retryAfter: verification.RESEND_SECONDS });
  }
  const issued = await verification.issueCode(user, { purpose: 'reset' });
  if (!issued.sent && issued.retryAfter > 0) {
    return res.status(429).json({
      error: 'TooSoon', code: 'TOO_SOON', retryAfter: issued.retryAfter,
      message: `Please wait ${issued.retryAfter} seconds before asking for a new code.`,
    });
  }
  if (!issued.sent) {
    return res.status(502).json({ error: 'EmailFailed', message: 'We could not send the email right now. Please try again in a minute.' });
  }
  return res.json({ message: RESET_SENT, email: data.email, ...codeInfo(issued) });
});

/**
 * POST /api/auth/reset-password   (release 1.3)
 * Body: { email, code, password }  ->  saves the new password and logs the user in ({ token, user }).
 * Logins made before the reset stop working.
 */
router.post('/reset-password', authLimiter, async (req, res) => {
  const { errors, data } = validateResetPassword(req.body);
  if (hasErrors(errors)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please fix the highlighted fields.', fields: errors });
  }
  const { rows } = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [data.email]);
  const user = rows[0];
  if (!user) return codeError(res, { reason: 'expired' }); // same answer as an old code

  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
  const changedAt = new Date(); // the server's own clock, so the new login token is never older than this
  const result = await verification.checkCode(user.id, data.code, {
    purpose: 'reset',
    // Entering the emailed code also proves the email address, so it counts as verified.
    onSuccess: (client) => client.query(
      'UPDATE users SET password_hash = $2, password_changed_at = $3, email_verified = true WHERE id = $1',
      [user.id, passwordHash, changedAt],
    ),
  });
  if (!result.ok) return codeError(res, result);
  if (!user.is_active) {
    return res.status(403).json({ error: 'Forbidden', message: 'Your password was changed, but this account is suspended. Contact support.' });
  }
  await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  return res.json({
    message: 'Your password was changed. You are now logged in.',
    token: signToken(user),
    user: toPublicUser({ ...user, email_verified: true }),
  });
});

/**
 * PATCH /api/auth/me   (release 1.3, "My profile")
 * Body: { fullName, phone }  - the email (login and codes) cannot be changed here.
 */
router.patch('/me', authenticate, async (req, res) => {
  const { errors, data } = validateProfile(req.body);
  if (!errors.phone && data.phone) {
    const taken = await db.query('SELECT 1 FROM users WHERE phone = $1 AND id <> $2', [data.phone, req.user.id]);
    if (taken.rows.length) errors.phone = 'This phone number is already used by another account.';
  }
  if (hasErrors(errors)) {
    const status = errors.phone && Object.keys(errors).length === 1 && errors.phone.startsWith('This phone') ? 409 : 400;
    return res.status(status).json({ error: status === 409 ? 'Conflict' : 'Validation failed', message: 'Please fix the highlighted fields.', fields: errors });
  }
  try {
    const { rows } = await db.query(
      `UPDATE users SET full_name = $2, phone = $3, updated_at = now() WHERE id = $1 RETURNING ${USER_COLUMNS}`,
      [req.user.id, data.fullName, data.phone],
    );
    return res.json({ message: 'Your profile was saved.', user: toPublicUser(rows[0]) });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Conflict', message: 'Please fix the highlighted fields.', fields: { phone: 'This phone number is already used by another account.' } });
    }
    throw err;
  }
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
