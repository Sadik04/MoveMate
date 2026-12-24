// Agency revenue fix: a same-area move (e.g. Bashundhara -> Bashundhara) used to be priced NaN,
// because Google leaves distanceMeters out of the answer when the route is 0 m. One NaN booking made
// the agency's revenue sum NaN, and the dashboard showed ৳0.
require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const db = require('../src/db');
const { getRoute, MIN_TRIP_KM } = require('../src/services/distance');
const { repairPrices } = require('../scripts/repairPrices');

const SHIFTY = '00000000-0000-4000-8000-000000000101';
const CUSTOMER = '00000000-0000-4000-8000-000000000002';
let server; let base;
const made = { estimates: [], bookings: [] };

async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const login = async (identifier, password) => (await call('POST', '/api/auth/login', { body: { identifier, password } })).body.token;

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await db.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [made.bookings]);
  await db.query('DELETE FROM estimates WHERE id = ANY($1::uuid[])', [made.estimates]);
  server.closeAllConnections?.();
  server.close();
  await db.pool.end();
});

test('Google answer without distanceMeters (same area) gives a real distance, not NaN', async () => {
  const realFetch = global.fetch;
  const key = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = 'test-key';
  global.fetch = async () => ({ ok: true, json: async () => ({ routes: [{ duration: '0s' }] }) });
  try {
    const p = { lat: 23.8193, lng: 90.4526 };
    const route = await getRoute(p, p);
    assert.equal(route.source, 'google');
    assert.ok(Number.isFinite(route.distanceKm));
    assert.equal(route.distanceKm, MIN_TRIP_KM);
    assert.ok(route.durationMin >= 10);
  } finally {
    global.fetch = realFetch;
    if (key === undefined) delete process.env.GOOGLE_MAPS_API_KEY; else process.env.GOOGLE_MAPS_API_KEY = key;
  }
});

test('a same-area estimate has a finite price', async () => {
  const est = await call('POST', '/api/estimates', {
    body: { pickupArea: 'bashundhara', pickupFloor: 2, pickupHasLift: false, dropoffArea: 'bashundhara', dropoffFloor: 1, dropoffHasLift: true, homeType: 'two_bhk', heavyItems: { fridge: 1 } },
  });
  assert.equal(est.status, 201);
  made.estimates.push(est.body.estimate.id);
  assert.ok(Number.isFinite(est.body.estimate.price.min) && est.body.estimate.price.min > 0);
  assert.equal(est.body.estimate.route.distanceKm, MIN_TRIP_KM);
});

test('repair fixes old NaN bookings, and the agency revenue counts them again', async () => {
  const staff = await login('agency@movemate.com', 'Agency@1234');
  const before = (await call('GET', '/api/agency/dashboard', { token: staff })).body.revenue;

  // An old, broken same-area move exactly as it was saved before the fix.
  const est = await call('POST', '/api/estimates', {
    body: { pickupArea: 'mirpur', pickupFloor: 3, pickupHasLift: false, dropoffArea: 'mirpur', dropoffFloor: 0, dropoffHasLift: false, homeType: 'one_bhk', heavyItems: {} },
  });
  const estimateId = est.body.estimate.id;
  made.estimates.push(estimateId);
  await db.query("UPDATE estimates SET distance_km = 'NaN', price_min = 'NaN', price_max = 'NaN' WHERE id = $1", [estimateId]);
  const { rows } = await db.query(
    `INSERT INTO bookings (customer_id, agency_id, estimate_id, pickup_address, dropoff_address, move_date, contact_phone,
                           status, total_price, advance_amount, completed_at)
     VALUES ($1, $2, $3, 'Road 1, Mirpur', 'Road 9, Mirpur', now(), '01700000002', 'completed', 'NaN', 'NaN', now()) RETURNING id`,
    [CUSTOMER, SHIFTY, estimateId],
  );
  const bookingId = rows[0].id;
  made.bookings.push(bookingId);
  await db.query("INSERT INTO payments (booking_id, amount, method, status) VALUES ($1, 'NaN', 'cash_on_delivery', 'pending')", [bookingId]);

  // This is the bug: the dashboard total becomes NaN (sent as null and shown as ৳0) without the fix.
  const broken = (await call('GET', '/api/agency/dashboard', { token: staff })).body.revenue;
  assert.ok(Number.isFinite(broken.total), 'a NaN booking must not wipe out the whole revenue');

  const client = await db.pool.connect();
  try {
    const fixed = await repairPrices(client);
    assert.ok(fixed.estimates >= 1 && fixed.bookings >= 1);
  } finally {
    client.release();
  }

  const b = (await db.query('SELECT total_price, advance_amount FROM bookings WHERE id = $1', [bookingId])).rows[0];
  const total = Number(b.total_price);
  assert.ok(Number.isFinite(total) && total > 0);
  assert.equal(Number(b.advance_amount), Math.round((total * 0.2) / 10) * 10);
  const pay = (await db.query('SELECT amount FROM payments WHERE booking_id = $1', [bookingId])).rows[0];
  assert.equal(Number(pay.amount), total, 'cash on delivery records the full price');
  const inv = (await db.query('SELECT total FROM invoices WHERE booking_id = $1', [bookingId])).rows[0];
  assert.equal(Number(inv.total), total, 'invoice re-created with the real price');

  const after = (await call('GET', '/api/agency/dashboard', { token: staff })).body.revenue;
  assert.equal(after.total, before.total + total);
  assert.equal(after.completedJobs, before.completedJobs + 1);

  // Running the repair again changes nothing (it runs on every deploy).
  const client2 = await db.pool.connect();
  try {
    assert.deepEqual(await repairPrices(client2), { estimates: 0, bookings: 0 });
  } finally {
    client2.release();
  }
});
