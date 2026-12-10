// Sprint 3 tests: booking (PB-05), advance payment (PB-06), agency requests (PB-07).
// Run after "npm run db:setup":   npm test
process.env.AUTH_RATE_LIMIT = '1000';
process.env.ESTIMATE_RATE_LIMIT = '1000';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const db = require('../src/db');
const { todayInDhaka } = require('../src/utils/estimateValidation');

const SHIFTY = '00000000-0000-4000-8000-000000000101'; // agency of agency@movemate.com
let server;
let base;
const createdBookings = [];
const createdEstimates = [];
const stamp = Date.now();

function addDays(days) {
  const d = new Date(`${todayInDhaka()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const DAY = addDays(12);
const BUSY_DAY = addDays(13);

async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}
async function login(identifier, password) {
  const r = await call('POST', '/api/auth/login', { body: { identifier, password } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.token;
}
async function newEstimate(token) {
  const r = await call('POST', '/api/estimates', {
    token,
    body: { pickupArea: 'dhanmondi', dropoffArea: 'gulshan', homeType: 'one_bhk', pickupFloor: 2, dropoffFloor: 1, heavyItems: {} },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  createdEstimates.push(r.body.estimate.id);
  return r.body.estimate;
}
async function book(token, estimate, overrides = {}) {
  const r = await call('POST', '/api/bookings', {
    token,
    body: {
      estimateId: estimate.id, agencyId: SHIFTY, moveDate: DAY, moveTime: '09:00',
      pickupAddress: 'TEST House 12, Road 5, Dhanmondi', dropoffAddress: 'TEST Road 4, Gulshan 1',
      contactPhone: '01711000002', ...overrides,
    },
  });
  if (r.status === 201) createdBookings.push(r.body.booking.id);
  return r;
}

let customer; let staff; let driver; let estimate;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  customer = await login('customer@movemate.com', 'Customer@1234');
  staff = await login('agency@movemate.com', 'Agency@1234');
  driver = await login('driver@movemate.com', 'Driver@1234');
  estimate = await newEstimate(customer);
});

after(async () => {
  const testUsers = await db.query("SELECT id FROM users WHERE email LIKE 'test.%@example.com'");
  const ids = testUsers.rows.map((r) => r.id);
  await db.query('DELETE FROM bookings WHERE id = ANY($1::uuid[]) OR customer_id = ANY($2::uuid[])', [createdBookings, ids]);
  await db.query('DELETE FROM estimates WHERE id = ANY($1::uuid[])', [createdEstimates]);
  await db.query("DELETE FROM users WHERE email LIKE 'test.%@example.com'");
  await db.query("DELETE FROM agencies WHERE name = 'Test Movers Sprint3'");
  server.close();
  await db.pool.end();
});

describe('booking a move (PB-05)', () => {
  test('guests and non-customers cannot book', async () => {
    assert.equal((await book(null, estimate)).status, 401);
    assert.equal((await book(driver, estimate)).status, 403);
  });

  test('date, time, addresses and phone are required', async () => {
    const r = await book(customer, estimate, { moveTime: '', pickupAddress: '', dropoffAddress: 'x', contactPhone: '123' });
    assert.equal(r.status, 400);
    for (const f of ['moveTime', 'pickupAddress', 'dropoffAddress', 'contactPhone']) assert.ok(r.body.fields[f], f);
    const past = await book(customer, estimate, { moveDate: addDays(-1) });
    assert.equal(past.status, 400);
    assert.ok(past.body.fields.moveDate);
  });

  test('a booking is saved as pending, priced by the server, and sent to the agency', async () => {
    const list = await call('GET', `/api/estimates/${estimate.id}/agencies?date=${DAY}`);
    const shifty = list.body.agencies.find((a) => a.id === SHIFTY);
    assert.ok(shifty, 'Shifty Movers should be offered for a 1 BHK from Dhanmondi');

    const r = await book(customer, estimate, { totalPrice: 1 }); // a fake price from the app is ignored
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const b = r.body.booking;
    assert.match(b.bookingNo, /^MM-\d+$/);
    assert.equal(b.status, 'pending');
    assert.equal(b.stage, 'awaiting_payment');
    assert.equal(b.totalPrice, shifty.price);
    assert.equal(b.advanceAmount, Math.round((shifty.price * 0.2) / 10) * 10);
    assert.equal(b.moveDate, DAY);
    assert.equal(b.moveTime, '09:00');

    const notes = await call('GET', '/api/notifications', { token: staff });
    assert.ok(notes.body.notifications.some((n) => n.bookingId === b.id && n.title.includes(b.bookingNo)));
  });

  test('the booking appears under My Bookings, and only there', async () => {
    const id = createdBookings[0];
    const mine = await call('GET', '/api/bookings', { token: customer });
    assert.ok(mine.body.bookings.some((b) => b.id === id));

    const other = await call('POST', '/api/auth/register', {
      body: { fullName: 'Test Other', email: `test.other.${stamp}@example.com`, password: 'Secret123' },
    });
    assert.equal((await call('GET', `/api/bookings/${id}`, { token: other.body.token })).status, 404);
    assert.equal((await call('GET', `/api/bookings/${id}`, { token: customer })).status, 200);
  });
});

describe('advance payment (PB-06)', () => {
  test('a declined card keeps the booking pending so the customer can retry', async () => {
    const id = createdBookings[0];
    const r = await call('POST', `/api/bookings/${id}/pay`, {
      token: customer, body: { method: 'card', cardNumber: '4000 0000 0000 0002', expiry: '12/30', cvc: '123' },
    });
    assert.equal(r.status, 402);
    assert.equal(r.body.booking.stage, 'awaiting_payment');
    assert.equal(r.body.booking.payment.status, 'failed');
  });

  test('bKash with a wrong PIN fails; bad details are rejected before charging', async () => {
    const id = createdBookings[0];
    const wrong = await call('POST', `/api/bookings/${id}/pay`, { token: customer, body: { method: 'bkash', walletNumber: '01711000002', pin: '11111' } });
    assert.equal(wrong.status, 402);
    assert.match(wrong.body.message, /PIN/);
    const bad = await call('POST', `/api/bookings/${id}/pay`, { token: customer, body: { method: 'bkash', walletNumber: '12', pin: '1' } });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.fields.walletNumber && bad.body.fields.pin);
  });

  test('a successful payment marks it PAID and the booking CONFIRMED', async () => {
    const id = createdBookings[0];
    const r = await call('POST', `/api/bookings/${id}/pay`, {
      token: customer, body: { method: 'card', cardNumber: '4242 4242 4242 4242', expiry: '12/30', cvc: '123' },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.booking.status, 'confirmed');
    assert.equal(r.body.booking.stage, 'awaiting_agency');
    assert.equal(r.body.booking.payment.status, 'paid');
    assert.equal(r.body.booking.payment.cardLast4, '4242');
    const { rows } = await db.query('SELECT count(*) AS n FROM payments WHERE booking_id = $1', [id]);
    assert.equal(Number(rows[0].n), 3); // two failed attempts + one success are all recorded
    assert.equal((await call('POST', `/api/bookings/${id}/pay`, { token: customer, body: { method: 'cash_on_delivery' } })).status, 409);
  });

  test('cash on delivery confirms the booking without an online payment', async () => {
    const r = await book(customer, estimate, { moveTime: '14:30' });
    const pay = await call('POST', `/api/bookings/${r.body.booking.id}/pay`, { token: customer, body: { method: 'cash_on_delivery' } });
    assert.equal(pay.status, 200);
    assert.equal(pay.body.booking.stage, 'awaiting_agency');
    assert.equal(pay.body.booking.paymentOption, 'cash_on_delivery');
    assert.equal(pay.body.booking.payment.status, 'pending');
  });
});

describe('agency requests (PB-07)', () => {
  test('new requests show up for the agency, with counts', async () => {
    const r = await call('GET', '/api/agency/requests?view=new', { token: staff });
    assert.equal(r.status, 200);
    const ids = r.body.requests.map((b) => b.id);
    for (const id of createdBookings) assert.ok(ids.includes(id));
    assert.ok(r.body.counts.new >= 2);
    const dash = await call('GET', '/api/agency/dashboard', { token: staff });
    assert.ok(dash.body.requests.pending >= 2);
  });

  test('another agency cannot see or answer the request', async () => {
    const other = await call('POST', '/api/auth/register', {
      body: { fullName: 'Test Staff', email: `test.staff.${stamp}@example.com`, password: 'Secret123', role: 'agency_staff', agencyName: 'Test Movers Sprint3' },
    });
    const list = await call('GET', '/api/agency/requests?view=all', { token: other.body.token });
    assert.equal(list.body.requests.length, 0);
    assert.equal((await call('POST', `/api/agency/requests/${createdBookings[0]}/accept`, { token: other.body.token })).status, 404);
    assert.equal((await call('POST', `/api/agency/requests/${createdBookings[0]}/accept`, { token: customer })).status, 403);
  });

  test('rejecting needs a reason, refunds the advance and notifies the customer', async () => {
    const id = createdBookings[0];
    const noReason = await call('POST', `/api/agency/requests/${id}/reject`, { token: staff, body: { reason: '' } });
    assert.equal(noReason.status, 400);

    const r = await call('POST', `/api/agency/requests/${id}/reject`, { token: staff, body: { reason: 'No crew free that morning' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.booking.stage, 'declined');
    assert.equal(r.body.booking.status, 'cancelled');
    assert.equal(r.body.booking.rejectReason, 'No crew free that morning');
    assert.equal(r.body.booking.payment.status, 'refunded');

    const notes = await call('GET', '/api/notifications', { token: customer });
    const n = notes.body.notifications.find((x) => x.bookingId === id);
    assert.ok(n && n.message.includes('No crew free that morning') && n.message.includes('refunded'));
    assert.ok(notes.body.unread >= 1);

    assert.equal((await call('POST', `/api/agency/requests/${id}/accept`, { token: staff })).status, 409);
  });

  test('accepting is a single action and notifies the customer', async () => {
    const id = createdBookings[1];
    const r = await call('POST', `/api/agency/requests/${id}/accept`, { token: staff });
    assert.equal(r.status, 200);
    assert.equal(r.body.booking.stage, 'accepted');
    const notes = await call('GET', '/api/notifications', { token: customer });
    assert.ok(notes.body.notifications.some((x) => x.bookingId === id && x.title.includes('accepted')));
    await call('POST', '/api/notifications/read-all', { token: customer });
    assert.equal((await call('GET', '/api/notifications', { token: customer })).body.unread, 0);
  });

  test('bookings use up trucks: a full agency is no longer offered that day', async () => {
    // Shifty Movers has 2 usable mini trucks.
    const first = await book(customer, estimate, { moveDate: BUSY_DAY });
    const second = await book(customer, estimate, { moveDate: BUSY_DAY, moveTime: '11:00' });
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    const list = await call('GET', `/api/estimates/${estimate.id}/agencies?date=${BUSY_DAY}`);
    assert.ok(!list.body.agencies.some((a) => a.id === SHIFTY));
    const third = await book(customer, estimate, { moveDate: BUSY_DAY, moveTime: '15:00' });
    assert.equal(third.status, 409);
  });
});
