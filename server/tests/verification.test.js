// Release 1.1: email verification at sign-up (a 6-digit code is emailed; no login until it is entered).
// Run after "npm run db:setup":   npm test
process.env.AUTH_RATE_LIMIT = '1000';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
require('./helpers'); // no real emails during tests
const db = require('../src/db');

let server;
let base;
const stamp = String(Date.now()).slice(-8);
let n = 0;
const person = () => {
  n += 1;
  return { fullName: 'Verify Tester', email: `verify.${stamp}.${n}@example.com`, password: 'Secret123' };
};

async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}
const verify = (email, code) => call('POST', '/api/auth/verify-email', { body: { email, code } });
const wrongCode = (code) => (code === '000000' ? '111111' : '000000');
/** Pretends the last code was sent long ago, so a new one may be requested now. */
const ageCode = (email) => db.query(
  "UPDATE email_codes SET sent_at = now() - interval '5 minutes' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email],
);

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await db.query('DELETE FROM users WHERE email LIKE $1', [`verify.${stamp}.%@example.com`]);
  server.close();
  await db.pool.end();
});

describe('sign-up needs the code from the email', () => {
  const p = person();
  let code;

  test('sign-up creates the account but gives no login until the code is entered', async () => {
    const health = await call('GET', '/api/health');
    assert.equal(health.body.emailVerification, 'console', 'no email settings on a laptop: codes are printed');

    const r = await call('POST', '/api/auth/register', { body: p });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.needsVerification, true);
    assert.equal(r.body.token, undefined, 'no token before verification');
    assert.equal(r.body.email, p.email);
    assert.match(r.body.devCode, /^\d{6}$/);
    assert.equal(r.body.retryAfter, 60);
    code = r.body.devCode;

    const { rows } = await db.query(
      'SELECT u.email_verified, c.code_hash, c.expires_at > now() + interval \'9 minutes\' AS ten_minutes FROM users u JOIN email_codes c ON c.user_id = u.id WHERE u.email = $1',
      [p.email],
    );
    assert.equal(rows[0].email_verified, false);
    assert.equal(rows[0].ten_minutes, true, 'code works for 10 minutes');
    assert.match(rows[0].code_hash, /^[0-9a-f]{64}$/, 'only a hash is stored');
    assert.notEqual(rows[0].code_hash, code);
  });

  test('logging in before verifying asks for the code and gives no token', async () => {
    const r = await call('POST', '/api/auth/login', { body: { identifier: p.email, password: p.password } });
    assert.equal(r.status, 403);
    assert.equal(r.body.code, 'EMAIL_NOT_VERIFIED');
    assert.equal(r.body.email, p.email);
    assert.equal(r.body.token, undefined);
    assert.equal(r.body.devCode, undefined, 'a code was sent seconds ago, so no new one yet');
    const wrongPassword = await call('POST', '/api/auth/login', { body: { identifier: p.email, password: 'Wrong1234' } });
    assert.equal(wrongPassword.status, 401, 'a wrong password never reveals the verification step');
  });

  test('a new code can be asked for only once a minute', async () => {
    const r = await call('POST', '/api/auth/resend-code', { body: { email: p.email } });
    assert.equal(r.status, 429);
    assert.ok(r.body.retryAfter > 0 && r.body.retryAfter <= 60);
  });

  test('a wrong or badly typed code is refused and counts the tries left', async () => {
    const bad = await verify(p.email, '12ab');
    assert.equal(bad.status, 400);
    assert.ok(bad.body.fields.code);
    const wrong = await verify(p.email, wrongCode(code));
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.code, 'WRONG_CODE');
    assert.equal(wrong.body.attemptsLeft, 4);
  });

  test('the right code verifies the email and logs the user in; it cannot be used twice', async () => {
    const r = await verify(p.email.toUpperCase(), ` ${code} `);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(r.body.token);
    assert.equal(r.body.user.email, p.email);
    assert.equal(r.body.user.emailVerified, true);
    const me = await call('GET', '/api/auth/me', { token: r.body.token });
    assert.equal(me.status, 200);
    assert.equal((await verify(p.email, code)).status, 409, 'already verified');
    const login = await call('POST', '/api/auth/login', { body: { identifier: p.email, password: p.password } });
    assert.equal(login.status, 200);
    const { rows } = await db.query('SELECT 1 FROM email_codes WHERE user_id = $1', [r.body.user.id]);
    assert.equal(rows.length, 0, 'used code is deleted');
  });
});

describe('codes run out', () => {
  test('after 5 wrong tries the code stops working, and a new code works', async () => {
    const p = person();
    const r = await call('POST', '/api/auth/register', { body: p });
    for (let i = 1; i <= 4; i += 1) {
      assert.equal((await verify(p.email, wrongCode(r.body.devCode))).body.attemptsLeft, 5 - i);
    }
    const fifth = await verify(p.email, wrongCode(r.body.devCode));
    assert.equal(fifth.status, 429);
    assert.equal(fifth.body.code, 'TOO_MANY_TRIES');
    assert.equal((await verify(p.email, r.body.devCode)).status, 429, 'even the right code is refused now');

    await ageCode(p.email);
    const again = await call('POST', '/api/auth/resend-code', { body: { email: p.email } });
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.match(again.body.devCode, /^\d{6}$/);
    if (again.body.devCode !== r.body.devCode) assert.equal((await verify(p.email, r.body.devCode)).status, 400, 'old code replaced');
    assert.equal((await verify(p.email, again.body.devCode)).status, 200);
  });

  test('an expired code is refused', async () => {
    const p = person();
    const r = await call('POST', '/api/auth/register', { body: p });
    await db.query("UPDATE email_codes SET expires_at = now() - interval '1 second' WHERE user_id = $1", [r.body.user.id]);
    const v = await verify(p.email, r.body.devCode);
    assert.equal(v.status, 400);
    assert.equal(v.body.code, 'CODE_EXPIRED');
  });

  test('logging in after a minute sends a fresh code', async () => {
    const p = person();
    await call('POST', '/api/auth/register', { body: p });
    await ageCode(p.email);
    const r = await call('POST', '/api/auth/login', { body: { identifier: p.email, password: p.password } });
    assert.equal(r.status, 403);
    assert.match(r.body.devCode, /^\d{6}$/);
    assert.equal((await verify(p.email, r.body.devCode)).status, 200);
  });

  test('unknown emails get the same answers as real ones', async () => {
    const v = await verify(`nobody.${stamp}@example.com`, '123456');
    assert.equal(v.status, 400);
    assert.equal(v.body.code, 'CODE_EXPIRED');
    const resend = await call('POST', '/api/auth/resend-code', { body: { email: `nobody.${stamp}@example.com` } });
    assert.equal(resend.status, 200);
    assert.equal(resend.body.devCode, undefined);
  });
});

describe('sending through Brevo', () => {
  const realFetch = globalThis.fetch;
  let sent = [];
  let brevoStatus = 201;

  before(() => {
    process.env.BREVO_API_KEY = 'test-key';
    process.env.EMAIL_FROM = 'noreply@movemate.test';
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('https://api.brevo.com/')) {
        sent.push({ url: String(url), headers: options.headers, body: JSON.parse(options.body) });
        return new Response(JSON.stringify({ messageId: 'x' }), { status: brevoStatus });
      }
      return realFetch(url, options);
    };
  });
  after(() => {
    globalThis.fetch = realFetch;
    delete process.env.BREVO_API_KEY;
    delete process.env.EMAIL_FROM;
  });

  test('the code is emailed and is not shown in the response', async () => {
    sent = [];
    const p = person();
    const r = await call('POST', '/api/auth/register', { body: p });
    assert.equal(r.status, 201);
    assert.equal(r.body.devCode, undefined);
    assert.equal((await call('GET', '/api/health')).body.emailVerification, 'email');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(sent[0].headers['api-key'], 'test-key');
    assert.equal(sent[0].body.sender.email, 'noreply@movemate.test');
    assert.equal(sent[0].body.to[0].email, p.email);
    const code = sent[0].body.textContent.match(/\b(\d{6})\b/)[1];
    assert.ok(sent[0].body.subject.includes(code));
    assert.ok(sent[0].body.htmlContent.includes(code));
    assert.equal((await verify(p.email, code)).status, 200);
  });

  test('if the email cannot be sent, the user is told and may ask again straight away', async () => {
    sent = [];
    brevoStatus = 401;
    const p = person();
    const r = await call('POST', '/api/auth/register', { body: p });
    assert.equal(r.status, 201);
    assert.match(r.body.message, /could not send/);
    assert.equal(r.body.retryAfter, 0);
    const again = await call('POST', '/api/auth/resend-code', { body: { email: p.email } });
    assert.equal(again.status, 502);
    brevoStatus = 201;
    const third = await call('POST', '/api/auth/resend-code', { body: { email: p.email } });
    assert.equal(third.status, 200, JSON.stringify(third.body));
    assert.equal(sent.length, 3);
  });
});

describe('deployed without email settings', () => {
  test('sign-up works as before (no code) so the live site never locks people out', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      assert.equal((await call('GET', '/api/health')).body.emailVerification, 'off');
      const p = person();
      const r = await call('POST', '/api/auth/register', { body: p });
      assert.equal(r.status, 201);
      assert.ok(r.body.token);
      assert.equal(r.body.needsVerification, undefined);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  test('accounts made before this update (demo accounts) are already verified', async () => {
    const { rows } = await db.query("SELECT email_verified FROM users WHERE email IN ('customer@movemate.com', 'driver@movemate.com', 'agency@movemate.com', 'admin@movemate.com')");
    assert.equal(rows.length, 4);
    assert.ok(rows.every((r) => r.email_verified === true));
    const r = await call('POST', '/api/auth/login', { body: { identifier: 'customer@movemate.com', password: 'Customer@1234' } });
    assert.equal(r.status, 200);
  });
});
