// API tests for Sprint 1 (auth + role-based access).
// Run after "npm run db:setup":   npm test
process.env.AUTH_RATE_LIMIT = '1000';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const db = require('../src/db');

let server;
let base;
const stamp = Date.now();
const newCustomer = {
  fullName: 'Test Customer',
  email: `test.customer.${stamp}@example.com`,
  phone: `01${String(stamp).slice(-9).replace(/^./, '9')}`,
  password: 'Secret123',
};

async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

async function login(identifier, password) {
  const r = await call('POST', '/api/auth/login', { body: { identifier, password } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.token;
}

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await db.query('DELETE FROM users WHERE email LIKE $1', ['test.%@example.com']);
  await db.query("DELETE FROM agencies WHERE name = 'Test Agency Ltd.'");
  server.close();
  await db.pool.end();
});

test('health check reports the database is connected', async () => {
  const r = await call('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.database, 'connected');
});

test('register creates a customer and returns a token', async () => {
  const r = await call('POST', '/api/auth/register', { body: newCustomer });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.ok(r.body.token);
  assert.equal(r.body.user.role, 'customer');
  assert.equal(r.body.user.home, 'customer-home');
  assert.equal(r.body.user.password_hash, undefined);
});

test('password is stored hashed with bcrypt', async () => {
  const { rows } = await db.query('SELECT password_hash FROM users WHERE email = $1', [newCustomer.email]);
  assert.match(rows[0].password_hash, /^\$2[aby]\$12\$/);
  assert.notEqual(rows[0].password_hash, newCustomer.password);
});

test('registering the same email again returns 409', async () => {
  const r = await call('POST', '/api/auth/register', { body: newCustomer });
  assert.equal(r.status, 409);
  assert.ok(r.body.fields.email);
});

test('weak password and bad email are rejected with field errors', async () => {
  const r = await call('POST', '/api/auth/register', {
    body: { fullName: 'X Y', email: 'not-an-email', password: 'short' },
  });
  assert.equal(r.status, 400);
  assert.ok(r.body.fields.email);
  assert.ok(r.body.fields.password);
});

test('nobody can self-register as admin', async () => {
  const r = await call('POST', '/api/auth/register', {
    body: { ...newCustomer, email: `test.admin.${stamp}@example.com`, phone: undefined, role: 'admin' },
  });
  assert.equal(r.status, 400);
  assert.ok(r.body.fields.role);
});

test('agency staff registration also creates a pending agency', async () => {
  const r = await call('POST', '/api/auth/register', {
    body: { fullName: 'Test Staff', email: `test.agency.${stamp}@example.com`, password: 'Secret123', role: 'agency_staff', agencyName: 'Test Agency Ltd.' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const me = await call('GET', '/api/auth/me', { token: r.body.token });
  assert.equal(me.body.profile.agencyName, 'Test Agency Ltd.');
  assert.equal(me.body.profile.verificationStatus, 'pending');
});

test('login works with email and with phone number', async () => {
  const byEmail = await call('POST', '/api/auth/login', { body: { identifier: newCustomer.email.toUpperCase(), password: newCustomer.password } });
  assert.equal(byEmail.status, 200);
  const byPhone = await call('POST', '/api/auth/login', { body: { identifier: newCustomer.phone, password: newCustomer.password } });
  assert.equal(byPhone.status, 200);
  assert.equal(byPhone.body.user.email, newCustomer.email);
});

test('wrong password and unknown email give the same generic 401', async () => {
  const wrongPw = await call('POST', '/api/auth/login', { body: { identifier: newCustomer.email, password: 'Wrong1234' } });
  const unknown = await call('POST', '/api/auth/login', { body: { identifier: 'nobody@example.com', password: 'Wrong1234' } });
  assert.equal(wrongPw.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrongPw.body.message, unknown.body.message);
});

test('protected routes need a valid token (401)', async () => {
  assert.equal((await call('GET', '/api/auth/me')).status, 401);
  assert.equal((await call('GET', '/api/auth/me', { token: 'garbage' })).status, 401);
});

test('each demo role reaches its own home endpoint', async () => {
  const cases = [
    ['customer@movemate.com', 'Customer@1234', '/api/customer/home'],
    ['agency@movemate.com', 'Agency@1234', '/api/agency/dashboard'],
    ['driver@movemate.com', 'Driver@1234', '/api/driver/jobs'],
    ['admin@movemate.com', 'Admin@1234', '/api/admin/overview'],
  ];
  for (const [email, pw, path] of cases) {
    const token = await login(email, pw);
    const r = await call('GET', path, { token });
    assert.equal(r.status, 200, `${email} -> ${path}: ${JSON.stringify(r.body)}`);
  }
});

test('wrong-role API calls return 403', async () => {
  const token = await login('customer@movemate.com', 'Customer@1234');
  for (const path of ['/api/admin/overview', '/api/admin/users', '/api/agency/dashboard', '/api/driver/jobs']) {
    const r = await call('GET', path, { token });
    assert.equal(r.status, 403, path);
    assert.equal(r.body.error, 'Forbidden');
  }
});

test('suspended accounts cannot log in (403)', async () => {
  await db.query('UPDATE users SET is_active = false WHERE email = $1', [newCustomer.email]);
  const r = await call('POST', '/api/auth/login', { body: { identifier: newCustomer.email, password: newCustomer.password } });
  assert.equal(r.status, 403);
});

test('admin can list users, filtered by role', async () => {
  const token = await login('admin@movemate.com', 'Admin@1234');
  const r = await call('GET', '/api/admin/users?role=driver', { token });
  assert.equal(r.status, 200);
  assert.ok(r.body.users.length >= 1);
  assert.ok(r.body.users.every((u) => u.role === 'driver'));
});
