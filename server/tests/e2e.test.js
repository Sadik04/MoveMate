// EN-03 end-to-end test: one complete move through every role, exactly as in the demo.
// Guest estimate → sign up → book → pay → agency accepts → assigns truck → driver accepts →
// live GPS → statuses → invoice PDF → review → admin report. Every request must answer within 2 s (NFR-01).
process.env.AUTH_RATE_LIMIT = '1000';
process.env.ESTIMATE_RATE_LIMIT = '1000';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { signUp } = require('./helpers');
const db = require('../src/db');
const { todayInDhaka } = require('../src/utils/estimateValidation');

const SHIFTY = '00000000-0000-4000-8000-000000000101';
let server; let base;
let saved; let savedVehicles;
const timings = [];
const stamp = String(Date.now()).slice(-8);
let customerId;

async function call(method, path, { body, token, raw } = {}) {
  const start = performance.now();
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const out = raw ? { status: res.status, bytes: Buffer.from(await res.arrayBuffer()) } : { status: res.status, body: await res.json().catch(() => null) };
  timings.push({ path: `${method} ${path.replace(/[0-9a-f-]{36}/g, ':id').split('?')[0]}`, ms: performance.now() - start });
  return out;
}
const login = async (identifier, password) => (await call('POST', '/api/auth/login', { body: { identifier, password } })).body.token;

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  saved = (await db.query('SELECT rating, rating_count FROM agencies WHERE id = $1', [SHIFTY])).rows[0];
  savedVehicles = (await db.query('SELECT id, status, current_lat, current_lng FROM vehicles WHERE agency_id = $1', [SHIFTY])).rows;
});

after(async () => {
  if (customerId) {
    await db.query('DELETE FROM bookings WHERE customer_id = $1', [customerId]);
    await db.query('DELETE FROM estimates WHERE customer_id = $1', [customerId]);
    await db.query('DELETE FROM users WHERE id = $1', [customerId]);
  }
  await db.query('UPDATE agencies SET rating = $2, rating_count = $3 WHERE id = $1', [SHIFTY, saved.rating, saved.rating_count]);
  for (const v of savedVehicles) {
    await db.query('UPDATE vehicles SET status = $2, current_lat = $3, current_lng = $4 WHERE id = $1', [v.id, v.status, v.current_lat, v.current_lng]);
  }
  server.closeAllConnections?.();
  server.close();
  await db.pool.end();
});

test('a complete move, from guest estimate to admin report', async () => {
  const d = new Date(`${todayInDhaka()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 40);
  const moveDate = d.toISOString().slice(0, 10);

  // 1. Guest estimate (PB-02/03) and agency matching (PB-04)
  const est = await call('POST', '/api/estimates', { body: { pickupArea: 'mirpur', dropoffArea: 'dhanmondi', homeType: 'studio', pickupFloor: 2, dropoffFloor: 4, heavyItems: { double_bed: 1 } } });
  assert.equal(est.status, 201);
  const matches = await call('GET', `/api/estimates/${est.body.estimate.id}/agencies?date=${moveDate}`);
  assert.ok(matches.body.agencies.some((a) => a.id === SHIFTY));

  // 2. Sign up and book (PB-01, PB-05) - the guest estimate is re-used
  const reg = await signUp(call, { body: { fullName: 'Nadia Rahman', email: `e2e.${stamp}@example.com`, phone: `018${stamp}`, password: 'Secret123' } });
  assert.equal(reg.status, 201);
  customerId = reg.body.user.id;
  const customer = reg.body.token;
  const book = await call('POST', '/api/bookings', {
    token: customer,
    body: { estimateId: est.body.estimate.id, agencyId: SHIFTY, moveDate, moveTime: '09:00', pickupAddress: 'Road 6, Mirpur 10', dropoffAddress: 'House 7, Road 2, Dhanmondi', contactPhone: `018${stamp}` },
  });
  assert.equal(book.status, 201, JSON.stringify(book.body));
  const id = book.body.booking.id;

  // 3. Advance payment with bKash (PB-06)
  const pay = await call('POST', `/api/bookings/${id}/pay`, { token: customer, body: { method: 'bkash', walletNumber: `018${stamp}`, pin: '12345' } });
  assert.equal(pay.status, 200);
  assert.equal(pay.body.booking.status, 'confirmed');

  // 4. Agency accepts (PB-07) and assigns the nearest truck + a driver (PB-08/09)
  const staff = await login('agency@movemate.com', 'Agency@1234');
  const before = (await call('GET', '/api/agency/dashboard', { token: staff })).body.revenue;
  assert.equal((await call('POST', `/api/agency/requests/${id}/accept`, { token: staff })).status, 200);
  const alloc = await call('GET', `/api/agency/requests/${id}/allocation`, { token: staff });
  const truck = alloc.body.vehicles[0];
  const driver = alloc.body.drivers.find((x) => x.verified && !x.busy);
  assert.ok(truck.nearest && driver);
  assert.equal((await call('POST', `/api/agency/requests/${id}/assign`, { token: staff, body: { vehicleId: truck.id, driverId: driver.id } })).status, 200);

  // 5. Driver accepts, shares GPS and taps the statuses (PB-10/11); customer tracks it
  const driverToken = await login(driver.name === 'Karim Hossain' ? 'driver@movemate.com' : 'driver2@movemate.com', 'Driver@1234');
  assert.equal((await call('POST', `/api/driver/jobs/${id}/accept`, { token: driverToken })).status, 200);
  assert.equal((await call('POST', `/api/driver/jobs/${id}/location`, { token: driverToken, body: { lat: 23.8150, lng: 90.3670, heading: 180, speed: 8, accuracy: 6 } })).status, 200);
  const track = await call('GET', `/api/bookings/${id}/tracking`, { token: customer });
  assert.equal(track.body.tracking.truck.lat, 23.815);
  for (const status of ['arrived_at_pickup', 'in_transit', 'completed']) {
    assert.equal((await call('POST', `/api/driver/jobs/${id}/status`, { token: driverToken, body: { status } })).status, 200);
  }

  // The agency's revenue includes the completed move straight away (A1 dashboard)
  const booked = (await db.query('SELECT total_price FROM bookings WHERE id = $1', [id])).rows[0];
  const afterRev = (await call('GET', '/api/agency/dashboard', { token: staff })).body.revenue;
  console.log('  revenue before', before, 'after', afterRev, 'price', booked.total_price);
  assert.equal(afterRev.completedJobs, before.completedJobs + 1);
  assert.equal(afterRev.total, before.total + Number(booked.total_price));

  // 6. Notifications arrived for the customer (PB-12)
  const notes = await call('GET', '/api/notifications', { token: customer });
  const titles = notes.body.notifications.map((n) => n.title).join(' | ');
  for (const word of ['accepted', 'Truck assigned', 'dispatched', 'arrived', 'in transit', 'completed']) assert.match(titles, new RegExp(word, 'i'));

  // 7. Invoice + PDF (PB-13) and a review (PB-14)
  const inv = await call('GET', `/api/bookings/${id}/invoice`, { token: customer });
  assert.equal(inv.body.invoice.balanceDue, Math.round((inv.body.invoice.total - inv.body.invoice.advancePaid) * 100) / 100);
  const pdf = await call('GET', `/api/bookings/${id}/invoice.pdf`, { token: customer, raw: true });
  assert.equal(pdf.bytes.subarray(0, 8).toString(), '%PDF-1.4');
  assert.equal((await call('POST', `/api/bookings/${id}/review`, { token: customer, body: { rating: 5, comment: 'Fast and careful!' } })).status, 201);

  // 8. Admin sees it in the report (PB-15)
  const admin = await login('admin@movemate.com', 'Admin@1234');
  const report = await call('GET', `/api/admin/reports?from=${todayInDhaka()}&to=${todayInDhaka()}`, { token: admin });
  assert.ok(report.body.totals.completed >= 1);

  // NFR-01: every request in the whole flow answered within 2 seconds
  const slow = timings.filter((t) => t.ms > 2000);
  assert.deepEqual(slow, [], `slow requests: ${slow.map((t) => `${t.path} ${Math.round(t.ms)} ms`).join(', ')}`);
  console.log(`  ${timings.length} requests, slowest ${Math.round(Math.max(...timings.map((t) => t.ms)))} ms`);
});
