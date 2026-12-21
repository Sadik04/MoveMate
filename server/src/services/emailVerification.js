// 6-digit codes sent by email (release 1.1 sign-up verification, release 1.3 password reset).
// purpose 'verify': a new account must enter the code before it can log in.
// purpose 'reset':  "Forgot password?" - the code lets the user choose a new password.
//
// Three modes, chosen from the settings:
//   'email'   - BREVO_API_KEY and EMAIL_FROM are set: the code is emailed.
//   'console' - on a laptop / in tests (no email settings, NODE_ENV not production):
//               the code is printed in the server window and returned as devCode, so you can test.
//   'off'     - deployed (NODE_ENV=production) without email settings: sign-up works as before
//               (no code), so a missing setting never locks users out of the live site.

const crypto = require('crypto');
const config = require('../config');
const db = require('../db');
const { sendEmail, isConfigured } = require('./email');

const CODE_MINUTES = 10;     // a code works for 10 minutes
const MAX_ATTEMPTS = 5;      // then a new code is needed
const RESEND_SECONDS = 60;   // wait between two codes

// Each purpose has its own table, so a reset code never works as a sign-up code (and the other way round).
const TABLE = { verify: 'email_codes', reset: 'password_reset_codes' };
const tableFor = (purpose) => {
  const t = TABLE[purpose];
  if (!t) throw new Error(`Unknown code purpose: ${purpose}`);
  return t;
};

function mode() {
  if (isConfigured()) return 'email';
  return process.env.NODE_ENV === 'production' ? 'off' : 'console';
}
const isEnabled = () => mode() !== 'off';

/** Keyed hash, so the database never holds a usable code. */
function hashCode(userId, code) {
  return crypto.createHmac('sha256', config.jwtSecret).update(`${userId}:${code}`).digest('hex');
}

const WORDING = {
  verify: {
    subject: (code) => `${code} is your MoveMate code`,
    line: (code) => `Your MoveMate verification code is ${code}.`,
    lead: 'Enter this code to finish creating your account:',
    ignore: "If you didn't create a MoveMate account, you can ignore this email.",
  },
  reset: {
    subject: (code) => `${code} is your MoveMate password reset code`,
    line: (code) => `Your MoveMate password reset code is ${code}.`,
    lead: 'Enter this code to choose a new password:',
    ignore: "If you didn't ask to reset your password, you can ignore this email. Your password stays the same.",
  },
};

function emailContent(name, code, purpose = 'verify') {
  const w = WORDING[purpose];
  const first = String(name || '').split(' ')[0] || 'there';
  const text = [
    `Hi ${first},`,
    '',
    w.line(code),
    `It works for ${CODE_MINUTES} minutes.`,
    '',
    w.ignore,
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#111827">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:460px;background:#ffffff;border-radius:12px;padding:28px" cellpadding="0" cellspacing="0">
<tr><td style="font-size:20px;font-weight:bold;color:#2563eb">MoveMate</td></tr>
<tr><td style="padding-top:18px;font-size:15px">Hi ${first.replace(/[<>&"]/g, '')},</td></tr>
<tr><td style="padding-top:10px;font-size:15px">${w.lead}</td></tr>
<tr><td style="padding:18px 0;font-size:32px;font-weight:bold;letter-spacing:8px">${code}</td></tr>
<tr><td style="font-size:13px;color:#6b7280">It works for ${CODE_MINUTES} minutes. ${w.ignore}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: w.subject(code), text, html };
}

/**
 * Creates a new code for the user and sends it.
 * Returns { sent, retryAfter, devCode? }. When the last code is younger than 60 seconds
 * (and force is false) nothing is sent and retryAfter says how long to wait.
 */
async function issueCode(user, { force = false, purpose = 'verify' } = {}) {
  const table = tableFor(purpose);
  if (!force) {
    const prev = await db.query(
      `SELECT EXTRACT(EPOCH FROM (now() - sent_at))::float AS waited FROM ${table} WHERE user_id = $1`,
      [user.id],
    );
    const waited = prev.rows[0]?.waited;
    if (waited !== undefined && waited < RESEND_SECONDS) {
      return { sent: false, retryAfter: Math.ceil(RESEND_SECONDS - waited) };
    }
  }

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await db.query(
    `INSERT INTO ${table} (user_id, code_hash, expires_at, attempts, sent_at)
     VALUES ($1, $2, now() + make_interval(mins => $3::int), 0, now())
     ON CONFLICT (user_id) DO UPDATE
       SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0, sent_at = now()`,
    [user.id, hashCode(user.id, code), CODE_MINUTES],
  );

  if (mode() === 'email') {
    const { subject, text, html } = emailContent(user.full_name, code, purpose);
    const ok = await sendEmail({ to: user.email, toName: user.full_name, subject, text, html });
    if (!ok) {
      // Let the user ask again straight away instead of waiting a minute for an email that never left.
      await db.query(`UPDATE ${table} SET sent_at = now() - interval '1 hour' WHERE user_id = $1`, [user.id]);
      return { sent: false, retryAfter: 0 };
    }
    return { sent: true, retryAfter: RESEND_SECONDS };
  }

  const label = purpose === 'reset' ? 'Password reset code' : 'Verification code';
  console.log(`[email] ${label} for ${user.email}: ${code}  (not emailed: BREVO_API_KEY / EMAIL_FROM are not set)`);
  return { sent: true, retryAfter: RESEND_SECONDS, devCode: code };
}

/**
 * Checks a code. Returns { ok: true } or { ok: false, reason: 'wrong' | 'expired' | 'tooMany', attemptsLeft }.
 * On success the code is deleted and, in the same transaction:
 *   'verify' marks the email verified; 'reset' runs onSuccess(client) (the route saves the new password).
 */
async function checkCode(userId, code, { purpose = 'verify', onSuccess } = {}) {
  const table = tableFor(purpose);
  return db.withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT code_hash, attempts, expires_at < now() AS expired FROM ${table} WHERE user_id = $1 FOR UPDATE`,
      [userId],
    );
    const row = rows[0];
    if (!row || row.expired) return { ok: false, reason: 'expired' };
    if (row.attempts >= MAX_ATTEMPTS) return { ok: false, reason: 'tooMany' };

    const given = Buffer.from(hashCode(userId, code), 'hex');
    const stored = Buffer.from(row.code_hash, 'hex');
    if (given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) {
      const attempts = row.attempts + 1;
      await client.query(`UPDATE ${table} SET attempts = $2 WHERE user_id = $1`, [userId, attempts]);
      const attemptsLeft = MAX_ATTEMPTS - attempts;
      return { ok: false, reason: attemptsLeft > 0 ? 'wrong' : 'tooMany', attemptsLeft };
    }

    await client.query(`DELETE FROM ${table} WHERE user_id = $1`, [userId]);
    if (purpose === 'verify') await client.query('UPDATE users SET email_verified = true WHERE id = $1', [userId]);
    if (onSuccess) await onSuccess(client);
    return { ok: true };
  });
}

module.exports = { mode, isEnabled, issueCode, checkCode, CODE_MINUTES, MAX_ATTEMPTS, RESEND_SECONDS };
