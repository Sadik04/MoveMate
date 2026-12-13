// Sprint 5 tests: driver jobs & transit status (PB-10), live GPS tracking & ETA (PB-11),
// real-time and push notifications (PB-12).
// Run after "npm run db:setup":   npm test
process.env.AUTH_RATE_LIMIT = '1000';
process.env.ESTIMATE_RATE_LIMIT = '1000';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const app = require('../src/app');
const db = require('../src/db');
const push = require('../src/services/push');
const { todayInDhaka } = require('../src/utils/estimateValidation');

const SHIFTY = '00000000-0000-4000-8000-000000000101';
const MINI_1 = '00000000-0000-4000-8000-000000000201';
const KARIM = '00000000-0000-4000-8000-000000000004';
const JAMAL = '00000000-0000-4000-8000-000000000005';
const GULSHAN = { lat: 23.7925, lng: 90.4078 };

let server; let base;
let staff; let customer; let karim; let jamal;
let savedVehicles;
const created = { bookings: [], estimates: [] };

function addDays(days) {
  const d = new Date(`${todayInDhaka()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function call(method, path_, { body, token } = {}) {
  const res = await fetch(base + path_, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function login(identifier, password) {
  const r = await call('POST', '/api/auth/login', { body: { identifier, password } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.token;
}
/** Accepted, confirmed (cash on delivery) booking with Shifty, assigned to a driver. */
async function assignedBooking(driverId, date, moveTime = '10:00') {
  const est = await call('POST', '/api/estimates', {
    token: customer, body: { pickupArea: 'dhanmondi', dropoffArea: 'gulshan', homeType: 'one_bhk', pickupFloor: 1, dropoffFloor: 1, heavyItems: {} },
  });
  created.estimates.push(est.body.estimate.id);
  const b = await call('POST', '/api/bookings', {
    token: customer,
    body: { estimateId: est.body.estimate.id, agencyId: SHIFTY, moveDate: date, moveTime, pickupAddress: 'TEST House 12, Dhanmondi', dropoffAddress: 'TEST Road 4, Gulshan', contactPhone: '01711000002' },
  });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const id = b.body.booking.id;
  created.bookings.push(id);
  await call('POST', `/api/bookings/${id}/pay`, { token: customer, body: { method: 'cash_on_delivery' } });
  await call('POST', `/api/agency/requests/${id}/accept`, { token: staff });
  const a = await call('POST', `/api/agency/requests/${id}/assign`, { token: staff, body: { vehicleId: MINI_1, driverId } });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  return id;
}

/** Opens the live event stream and collects events. */
async function openStream(token) {
  const controller = new AbortController();
  const res = await fetch(`${base}/api/events`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const received = [];
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let cut;
        while ((cut = buffer.indexOf('\n\n')) >= 0) {
          const chunk = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const type = /^event: (.+)$/m.exec(chunk)?.[1];
          const data = /^data: (.+)$/m.exec(chunk)?.[1];
          if (type) received.push({ type, data: JSON.parse(data), at: Date.now() });
        }
      }
    } catch { /* closed */ }
  })();
  const waitFor = async (pred, ms = 5000) => {
    const start = Date.now();
    while (Date.now() - start < ms) {
      const hit = received.find(pred);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 25));
    }
    return null;
  };
  return { received, waitFor, close: () => controller.abort() };
}

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  staff = await login('agency@movemate.com', 'Agency@1234');
  customer = await login('customer@movemate.com', 'Customer@1234');
  karim = await login('driver@movemate.com', 'Driver@1234');
  jamal = await login('driver2@movemate.com', 'Driver@1234');
  savedVehicles = (await db.query('SELECT id, status, current_lat, current_lng FROM vehicles WHERE agency_id = $1', [SHIFTY])).rows;
});

after(async () => {
  await db.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [created.bookings]);
  await db.query('DELETE FROM estimates WHERE id = ANY($1::uuid[])', [created.estimates]);
  await db.query("DELETE FROM push_tokens WHERE token LIKE 'test-token-%'");
  for (const v of savedVehicles) {
    await db.query('UPDATE vehicles SET status = $2, current_lat = $3, current_lng = $4 WHERE id = $1', [v.id, v.status, v.current_lat, v.current_lng]);
  }
  server.closeAllConnections?.();
  server.close();
  await db.pool.end();
});

describe('driver jobs & transit status (PB-10)', () => {
  let id;
  before(async () => { id = await assignedBooking(JAMAL, addDays(24)); });

  test('a new dispatch shows date, pickup, drop-off and load, with accept / reject', async () => {
    const r = await call('GET', '/api/driver/jobs', { token: jamal });
    assert.equal(r.status, 200);
    const job = r.body.jobs.find((j) => j.id === id);
    assert.ok(job, 'job is listed');
    assert.equal(job.needsResponse, true);
    assert.equal(job.moveDate, addDays(24));
    assert.equal(job.pickup.address, 'TEST House 12, Dhanmondi');
    assert.equal(job.dropoff.address, 'TEST Road 4, Gulshan');
    assert.ok(job.loadM3 > 0);
    assert.ok(job.pickup.lat && job.dropoff.lng, 'map coordinates are included');
    assert.equal(job.nextStatus, null, 'no status buttons before accepting');
  });

  test('rejecting needs a reason, frees the job and tells the agency to reassign', async () => {
    assert.equal((await call('POST', `/api/driver/jobs/${id}/reject`, { token: jamal, body: { reason: 'no' } })).status, 400);
    const r = await call('POST', `/api/driver/jobs/${id}/reject`, { token: jamal, body: { reason: 'Truck tyre is flat today' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await call('GET', `/api/driver/jobs/${id}`, { token: jamal })).status, 404, 'job left the driver');
    const toAssign = await call('GET', '/api/agency/requests?view=to_assign', { token: staff });
    assert.ok(toAssign.body.requests.some((b) => b.id === id), 'back in the Assign list');
    const n = await call('GET', '/api/notifications', { token: staff });
    assert.ok(n.body.notifications.some((x) => x.bookingId === id && /declined/.test(x.title) && /tyre/.test(x.message)));
  });

  test('accepting sets "Dispatched", puts the truck on the job and notifies customer and agency', async () => {
    await call('POST', `/api/agency/requests/${id}/assign`, { token: staff, body: { vehicleId: MINI_1, driverId: KARIM } });
    const r = await call('POST', `/api/driver/jobs/${id}/accept`, { token: karim });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.job.status, 'dispatched');
    assert.equal(r.body.job.transit.label, 'Dispatched');
    assert.equal(r.body.job.nextStatus, 'arrived_at_pickup');
    assert.equal((await call('POST', `/api/driver/jobs/${id}/accept`, { token: karim })).status, 409, 'cannot accept twice');
    assert.equal((await call('POST', `/api/driver/jobs/${id}/reject`, { token: karim, body: { reason: 'changed my mind' } })).status, 409);
    const v = await db.query('SELECT status FROM vehicles WHERE id = $1', [MINI_1]);
    assert.equal(v.rows[0].status, 'on_job');
    const c = await call('GET', '/api/notifications', { token: customer });
    assert.ok(c.body.notifications.some((x) => x.bookingId === id && /dispatched/.test(x.title)));
    const s = await call('GET', '/api/notifications', { token: staff });
    assert.ok(s.body.notifications.some((x) => x.bookingId === id && /driver accepted/.test(x.title)));
    // allocation is closed once the truck is on its way
    assert.equal((await call('GET', `/api/agency/requests/${id}/allocation`, { token: staff })).status, 409);
  });

  test('statuses go in order and each one is visible to the customer and the agency', async () => {
    assert.equal((await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status: 'in_transit' } })).status, 409, 'cannot skip a step');
    assert.equal((await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status: 'flying' } })).status, 400);
    for (const status of ['arrived_at_pickup', 'in_transit']) {
      const r = await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status } });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const mine = await call('GET', `/api/bookings/${id}`, { token: customer });
      assert.equal(mine.body.booking.status, status);
      const theirs = await call('GET', '/api/agency/dashboard', { token: staff });
      assert.ok(theirs.body.liveJobs.some((b) => b.id === id && b.status === status));
    }
  });

  test('another driver cannot see or change the job', async () => {
    assert.equal((await call('GET', `/api/driver/jobs/${id}`, { token: jamal })).status, 404);
    assert.equal((await call('POST', `/api/driver/jobs/${id}/status`, { token: jamal, body: { status: 'completed' } })).status, 404);
  });

  test('"Completed" creates the invoice, frees the truck and ends tracking', async () => {
    const r = await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status: 'completed' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.job.status, 'completed');
    const inv = r.body.invoice;
    assert.match(inv.invoiceNo, /^INV-\d+$/);
    assert.equal(inv.advancePaid, 0, 'cash on delivery: nothing paid online');
    assert.equal(inv.balanceDue, inv.total);
    assert.equal(inv.lineItems.reduce((s, l) => s + l.amount, 0), Math.round(inv.total), 'line items add up to the total');
    const booking = await call('GET', `/api/bookings/${id}`, { token: customer });
    assert.equal(booking.body.booking.invoice.invoiceNo, inv.invoiceNo);
    assert.equal(booking.body.booking.stage, 'completed');
    assert.equal((await db.query('SELECT status FROM vehicles WHERE id = $1', [MINI_1])).rows[0].status, 'available');
    assert.equal((await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status: 'completed' } })).status, 409);
    const jobs = await call('GET', '/api/driver/jobs', { token: karim });
    assert.ok(jobs.body.completed.some((j) => j.id === id));
  });
});

describe('live GPS tracking & ETA (PB-11)', () => {
  let id;
  before(async () => { id = await assignedBooking(KARIM, addDays(25)); });

  test('tracking is not available before the driver sets off', async () => {
    const r = await call('GET', `/api/bookings/${id}/tracking`, { token: customer });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'not_started');
    assert.equal((await call('POST', `/api/driver/jobs/${id}/location`, { token: karim, body: GULSHAN })).status, 409);
  });

  test('after accepting, the customer sees the truck, the 4 steps and an ETA', async () => {
    await call('POST', `/api/driver/jobs/${id}/accept`, { token: karim });
    const r = await call('GET', `/api/bookings/${id}/tracking`, { token: customer });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const t = r.body.tracking;
    assert.equal(t.active, true);
    assert.deepEqual(t.steps.map((s) => s.key), ['dispatched', 'arrived_at_pickup', 'in_transit', 'completed']);
    assert.equal(t.steps[0].current, true);
    assert.ok(t.truck && typeof t.truck.lat === 'number', 'truck position from its last GPS');
    assert.equal(t.target, 'pickup');
    assert.ok(t.eta.minutes > 0 && ['google', 'estimated'].includes(t.eta.source));
    assert.equal(t.driver.name, 'Karim Hossain');
  });

  test('a new GPS position moves the truck and recalculates the ETA', async () => {
    // Truck is first in Gulshan (far from the Dhanmondi pickup) ...
    assert.equal((await call('POST', `/api/driver/jobs/${id}/location`, { token: karim, body: GULSHAN })).status, 200);
    const before_ = (await call('GET', `/api/bookings/${id}/tracking`, { token: customer })).body.tracking;
    assert.equal(before_.truck.lat, GULSHAN.lat);
    // ... then 1 km from the pickup
    const near = { lat: Math.round((before_.pickup.lat + 0.009) * 1e6) / 1e6, lng: before_.pickup.lng };
    const r = await call('POST', `/api/driver/jobs/${id}/location`, { token: karim, body: near });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const after_ = (await call('GET', `/api/bookings/${id}/tracking`, { token: customer })).body.tracking;
    assert.equal(after_.truck.lat, near.lat);
    assert.ok(after_.eta.distanceKm < before_.eta.distanceKm, `${after_.eta.distanceKm} < ${before_.eta.distanceKm}`);
    assert.ok(after_.eta.minutes < before_.eta.minutes, 'ETA recalculated');
    assert.ok(new Date(after_.truck.updatedAt) >= new Date(before_.truck.updatedAt));
    assert.equal((await call('POST', `/api/driver/jobs/${id}/location`, { token: karim, body: { lat: 200, lng: 90 } })).status, 400);
  });

  test('in transit, the ETA is to the drop-off', async () => {
    await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status: 'arrived_at_pickup' } });
    const arrived = (await call('GET', `/api/bookings/${id}/tracking`, { token: customer })).body.tracking;
    assert.equal(arrived.eta.minutes, 0);
    await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status: 'in_transit' } });
    const t = (await call('GET', `/api/bookings/${id}/tracking`, { token: customer })).body.tracking;
    assert.equal(t.target, 'dropoff');
    assert.ok(t.eta.minutes > 0);
  });

  test('only the customer, the agency, the assigned driver and admin can track', async () => {
    assert.equal((await call('GET', `/api/bookings/${id}/tracking`, { token: staff })).status, 200);
    assert.equal((await call('GET', `/api/bookings/${id}/tracking`, { token: karim })).status, 200);
    assert.equal((await call('GET', `/api/bookings/${id}/tracking`, { token: jamal })).status, 404);
    assert.equal((await call('GET', `/api/bookings/${id}/tracking`)).status, 401);
  });

  test('tracking ends when the move is completed', async () => {
    await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status: 'completed' } });
    const r = await call('GET', `/api/bookings/${id}/tracking`, { token: customer });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'completed');
    assert.equal((await call('POST', `/api/driver/jobs/${id}/location`, { token: karim, body: GULSHAN })).status, 409);
  });
});

describe('real-time notifications (PB-12)', () => {
  test('status changes reach the customer and agency live, within 3 seconds', async () => {
    const id = await assignedBooking(KARIM, addDays(26));
    const cust = await openStream(customer);
    const agency = await openStream(staff);
    try {
      await cust.waitFor((e) => e.type === 'ready');
      await agency.waitFor((e) => e.type === 'ready');
      const sentAt = Date.now();
      const r = await call('POST', `/api/driver/jobs/${id}/accept`, { token: karim });
      assert.equal(r.status, 200);
      const n = await cust.waitFor((e) => e.type === 'notification' && e.data.bookingId === id);
      const b = await agency.waitFor((e) => e.type === 'booking' && e.data.bookingId === id && e.data.status === 'dispatched');
      assert.ok(n, 'customer got the notification');
      assert.ok(b, 'agency got the status change');
      assert.ok(n.at - sentAt < 3000 && b.at - sentAt < 3000, `delivered in ${n.at - sentAt} / ${b.at - sentAt} ms`);

      await call('POST', `/api/driver/jobs/${id}/location`, { token: karim, body: GULSHAN });
      const t = await cust.waitFor((e) => e.type === 'tracking' && e.data.bookingId === id);
      assert.ok(t && t.data.lat === GULSHAN.lat, 'live position event');
    } finally {
      cust.close();
      agency.close();
    }
  });

  test('notifications have read / unread state: one at a time or all at once', async () => {
    const list = await call('GET', '/api/notifications', { token: customer });
    assert.ok(list.body.unread > 0);
    const first = list.body.notifications.find((n) => !n.isRead);
    assert.equal((await call('POST', `/api/notifications/${first.id}/read`, { token: customer })).status, 200);
    const after1 = await call('GET', '/api/notifications', { token: customer });
    assert.equal(after1.body.unread, list.body.unread - 1);
    assert.equal(after1.body.notifications.find((n) => n.id === first.id).isRead, true);
    // someone else's notification cannot be touched
    assert.equal((await call('POST', `/api/notifications/${first.id}/read`, { token: staff })).status, 404);
    await call('POST', '/api/notifications/read-all', { token: customer });
    assert.equal((await call('GET', '/api/notifications', { token: customer })).body.unread, 0);
  });

  test('push is off without Firebase settings; device tokens are validated', async () => {
    assert.equal((await call('GET', '/api/push/config', { token: customer })).body.enabled, false);
    assert.equal((await call('POST', '/api/push/tokens', { token: customer, body: { token: 'x' } })).status, 400);
    const r = await call('POST', '/api/push/tokens', { token: customer, body: { token: 'test-token-customer-browser-0001', platform: 'web' } });
    assert.equal(r.status, 201);
    assert.equal(r.body.pushEnabled, false);
  });

  test('with Firebase settings, events are pushed through FCM (signed request)', async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const file = path.join(os.tmpdir(), `mm-fcm-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify({
      project_id: 'movemate-test', client_email: 'push@movemate-test.iam.gserviceaccount.com',
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth2.googleapis.com/token',
    }));
    const calls = [];
    process.env.FIREBASE_SERVICE_ACCOUNT_FILE = file;
    push._reset();
    push._setFetch(async (url, opts) => {
      calls.push({ url, opts });
      if (url.includes('oauth2')) return { ok: true, status: 200, json: async () => ({ access_token: 'ya29.test', expires_in: 3600 }) };
      const { message } = JSON.parse(opts.body);
      if (message.token.endsWith('gone')) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ name: 'projects/movemate-test/messages/1' }) };
    });
    try {
      await call('POST', '/api/push/tokens', { token: customer, body: { token: 'test-token-customer-phone-gone', platform: 'android' } });
      const id = await assignedBooking(KARIM, addDays(27));
      await call('POST', `/api/driver/jobs/${id}/accept`, { token: karim });
      const start = Date.now();
      while (Date.now() - start < 5000 && !calls.some((c) => c.url.includes('messages:send') && c.opts.body.includes('dispatched'))) {
        await new Promise((r) => setTimeout(r, 50));
      }
      const oauth = calls.find((c) => c.url.includes('oauth2'));
      assert.ok(oauth, 'asked Google for an access token');
      const jwt = new URLSearchParams(oauth.opts.body).get('assertion');
      const [h, p, sig] = jwt.split('.');
      assert.ok(crypto.createVerify('RSA-SHA256').update(`${h}.${p}`).verify(publicKey, Buffer.from(sig, 'base64url')), 'JWT is signed with the service account key');
      const sends = calls.filter((c) => c.url === 'https://fcm.googleapis.com/v1/projects/movemate-test/messages:send');
      const toCustomer = sends.map((c) => JSON.parse(c.opts.body).message).filter((m) => m.notification.title.includes('dispatched'));
      assert.ok(toCustomer.some((m) => m.token === 'test-token-customer-browser-0001' && m.data.bookingId === id), 'sent to the customer browser');
      assert.equal(sends[0].opts.headers.Authorization, 'Bearer ya29.test');
      await new Promise((r) => setTimeout(r, 300));
      const left = await db.query("SELECT token FROM push_tokens WHERE token = 'test-token-customer-phone-gone'");
      assert.equal(left.rows.length, 0, 'an unregistered device token is removed');
    } finally {
      delete process.env.FIREBASE_SERVICE_ACCOUNT_FILE;
      push._reset();
      push._setFetch((...args) => fetch(...args));
      fs.unlinkSync(file);
    }
  });
});
