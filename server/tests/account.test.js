// Release 1.3: My profile (edit name + phone) and Forgot password (code by email).
// Run after "npm run db:setup":   npm test
process.env.AUTH_RATE_LIMIT = '1000';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { signUp } = require('./helpers'); // no real emails during tests
const db = require('../src/db');

let server;
let base;
const stamp = String(Date.now()).slice(-8);
let n = 0;
const person = (extra = {}) => {
  n += 1;
  return { fullName: 'Account Tester', email: `account.${stamp}.${n}@example.com`, password: 'Secret123', ...extra };
};
// A phone number nobody else uses: 01 + 9 digits from the timestamp and counter.
const freePhone = () => { n += 1; return `017${String(Number(stamp) + n).padStart(8, '0').slice(-8)}`; };

async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}
const forgot = (email) => call('POST', '/api/auth/forgot-password', { body: { email } });
const reset = (email, code, password) => call('POST', '/api/auth/reset-password', { body: { email, code, password } });
const login = (identifier, password) => call('POST', '/api/auth/login', { body: { identifier, password } });
const ageResetCode = (email) => db.query(
  "UPDATE password_reset_codes SET sent_at = now() - interval '5 minutes' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email],
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await db.query('DELETE FROM users WHERE email LIKE $1', [`account.${stamp}.%@example.com`]);
  server.close();
  await db.pool.end();
});

describe('My profile', () => {
  let token;
  let me;

  before(async () => {
    const r = await signUp(call, { body: person() });
    token = r.body.token;
    me = r.body.user;
  });

  test('shows name, phone and email', async () => {
    const r = await call('GET', '/api/auth/me', { token });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.fullName, 'Account Tester');
    assert.equal(r.body.user.email, me.email);
    assert.equal(r.body.user.phone, null);
  });

  test('name and phone can be changed; the phone is stored as +880…', async () => {
    const phone = freePhone();
    const r = await call('PATCH', '/api/auth/me', { token, body: { fullName: '  Rahima Khatun ', phone } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.user.fullName, 'Rahima Khatun');
    assert.equal(r.body.user.phone, `+880${phone.slice(1)}`);
    const again = await call('GET', '/api/auth/me', { token });
    assert.equal(again.body.user.fullName, 'Rahima Khatun');
    assert.equal((await login(phone, 'Secret123')).status, 200, 'can log in with the new phone');
  });

  test('the phone can be removed (it is optional)', async () => {
    const r = await call('PATCH', '/api/auth/me', { token, body: { fullName: 'Rahima Khatun', phone: '' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.phone, null);
  });

  test('the email cannot be changed', async () => {
    const r = await call('PATCH', '/api/auth/me', { token, body: { fullName: 'Rahima', phone: '', email: 'new@example.com' } });
    assert.equal(r.status, 400);
    assert.ok(r.body.fields.email);
    const { rows } = await db.query('SELECT email FROM users WHERE id = $1', [me.id]);
    assert.equal(rows[0].email, me.email);
  });

  test('bad names and phone numbers are refused', async () => {
    const r = await call('PATCH', '/api/auth/me', { token, body: { fullName: 'A', phone: '12345' } });
    assert.equal(r.status, 400);
    assert.ok(r.body.fields.fullName);
    assert.ok(r.body.fields.phone);
  });

  test("another account's phone number is refused", async () => {
    const phone = freePhone();
    const other = await signUp(call, { body: person({ phone }) });
    assert.equal(other.status, 201);
    const r = await call('PATCH', '/api/auth/me', { token, body: { fullName: 'Rahima', phone } });
    assert.equal(r.status, 409);
    assert.match(r.body.fields.phone, /already used/);
  });

  test('you must be logged in', async () => {
    assert.equal((await call('PATCH', '/api/auth/me', { body: { fullName: 'X Y', phone: '' } })).status, 401);
  });
});

describe('Forgot password', () => {
  test('a code is sent, and with it a new password logs the user in', async () => {
    const p = person();
    const old = await signUp(call, { body: p });

    const f = await forgot(p.email.toUpperCase());
    assert.equal(f.status, 200);
    assert.match(f.body.devCode, /^\d{6}$/);
    assert.equal(f.body.retryAfter, 60);
    const { rows } = await db.query('SELECT code_hash FROM password_reset_codes WHERE user_id = $1', [old.body.user.id]);
    assert.match(rows[0].code_hash, /^[0-9a-f]{64}$/, 'only a hash is stored');

    await sleep(1100); // the old login token is from an earlier second
    const r = await reset(p.email, f.body.devCode, 'NewPass456');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(r.body.token);
    assert.equal((await call('GET', '/api/auth/me', { token: r.body.token })).status, 200, 'new login works');

    assert.equal((await login(p.email, 'Secret123')).status, 401, 'old password no longer works');
    assert.equal((await login(p.email, 'NewPass456')).status, 200, 'new password works');
    const stale = await call('GET', '/api/auth/me', { token: old.body.token });
    assert.equal(stale.status, 401, 'logins from before the reset are signed out');
    assert.match(stale.body.message, /password was changed/);
    assert.equal((await reset(p.email, f.body.devCode, 'Another789')).status, 400, 'a code works only once');
  });

  test('unknown emails get the same answer and no code', async () => {
    const f = await forgot(`nobody.${stamp}@example.com`);
    assert.equal(f.status, 200);
    assert.equal(f.body.devCode, undefined);
    assert.equal(f.body.message, (await forgot(`nobody2.${stamp}@example.com`)).body.message);
    const r = await reset(`nobody.${stamp}@example.com`, '123456', 'NewPass456');
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'CODE_EXPIRED');
  });

  test('a wrong code counts down, and after 5 the code stops working', async () => {
    const p = person();
    await signUp(call, { body: p });
    const { body: { devCode } } = await forgot(p.email);
    const wrong = devCode === '000000' ? '111111' : '000000';
    for (let left = 4; left >= 1; left -= 1) {
      assert.equal((await reset(p.email, wrong, 'NewPass456')).body.attemptsLeft, left);
    }
    assert.equal((await reset(p.email, wrong, 'NewPass456')).status, 429);
    assert.equal((await reset(p.email, devCode, 'NewPass456')).status, 429, 'even the right code is refused now');
    assert.equal((await login(p.email, 'Secret123')).status, 200, 'password unchanged');
  });

  test('a weak new password is refused and the code is not used up', async () => {
    const p = person();
    await signUp(call, { body: p });
    const { body: { devCode } } = await forgot(p.email);
    const weak = await reset(p.email, devCode, 'short');
    assert.equal(weak.status, 400);
    assert.ok(weak.body.fields.password);
    assert.equal((await reset(p.email, devCode, 'GoodPass789')).status, 200);
  });

  test('one code a minute; an expired code is refused', async () => {
    const p = person();
    await signUp(call, { body: p });
    const first = await forgot(p.email);
    const tooSoon = await forgot(p.email);
    assert.equal(tooSoon.status, 429);
    assert.ok(tooSoon.body.retryAfter > 0);
    await db.query("UPDATE password_reset_codes SET expires_at = now() - interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [p.email]);
    const r = await reset(p.email, first.body.devCode, 'NewPass456');
    assert.equal(r.body.code, 'CODE_EXPIRED');
    await ageResetCode(p.email);
    const second = await forgot(p.email);
    assert.equal(second.status, 200);
    assert.equal((await reset(p.email, second.body.devCode, 'NewPass456')).status, 200);
  });

  test('a reset code is not a sign-up code, and resetting also verifies the email', async () => {
    const p = person();
    const reg = await call('POST', '/api/auth/register', { body: p }); // not verified yet
    await db.query("UPDATE email_codes SET sent_at = now() - interval '5 minutes' WHERE user_id = $1", [reg.body.user.id]);
    const f = await forgot(p.email);
    assert.equal(f.status, 200);
    const verifyWithResetCode = await call('POST', '/api/auth/verify-email', { body: { email: p.email, code: f.body.devCode } });
    if (f.body.devCode !== reg.body.devCode) assert.equal(verifyWithResetCode.status, 400, 'reset code does not verify sign-up');
    const r = await reset(p.email, f.body.devCode, 'NewPass456');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.user.emailVerified, true);
    assert.equal((await login(p.email, 'NewPass456')).status, 200, 'no verification step any more');
  });

  test('the reset email says it is a password reset', async () => {
    const p = person();
    await signUp(call, { body: p }); // before turning email on, so the sign-up code is shown here
    const realFetch = globalThis.fetch;
    const sent = [];
    process.env.BREVO_API_KEY = 'test-key';
    process.env.EMAIL_FROM = 'noreply@movemate.test';
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('https://api.brevo.com/')) {
        sent.push(JSON.parse(options.body));
        return new Response('{"messageId":"x"}', { status: 201 });
      }
      return realFetch(url, options);
    };
    try {
      const f = await forgot(p.email);
      assert.equal(f.status, 200);
      assert.equal(f.body.devCode, undefined, 'the code is only in the email');
      assert.equal(sent.length, 1);
      assert.match(sent[0].subject, /password reset code/);
      assert.match(sent[0].textContent, /reset your password/);
      const code = sent[0].textContent.match(/\b(\d{6})\b/)[1];
      assert.equal((await reset(p.email, code, 'NewPass456')).status, 200);
    } finally {
      globalThis.fetch = realFetch;
      delete process.env.BREVO_API_KEY;
      delete process.env.EMAIL_FROM;
    }
  });

  test('on a live server without email settings, reset says it is not available', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const r = await forgot('customer@movemate.com');
      assert.equal(r.status, 503);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});
