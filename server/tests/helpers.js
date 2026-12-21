// Shared test helpers (Release 1.1: email verification).
require('../src/config'); // loads server/.env first, so the lines below win

// Tests never send real emails, even if server/.env has Brevo settings:
// without them the server prints the code and returns it as devCode.
delete process.env.BREVO_API_KEY;
delete process.env.EMAIL_FROM;

/**
 * Signs up and enters the code from the "email", like a real user.
 * Returns the same shape as before verification existed: { status, body: { token, user, ... } }.
 * Failed sign-ups (400, 409) are returned unchanged.
 */
async function signUp(call, { body }) {
  const reg = await call('POST', '/api/auth/register', { body });
  if (reg.status !== 201 || !reg.body.needsVerification) return reg;
  const v = await call('POST', '/api/auth/verify-email', { body: { email: reg.body.email, code: reg.body.devCode } });
  if (v.status !== 200) throw new Error(`verify-email failed: ${v.status} ${JSON.stringify(v.body)}`);
  return { status: reg.status, body: { ...reg.body, token: v.body.token, user: v.body.user } };
}

module.exports = { signUp };
