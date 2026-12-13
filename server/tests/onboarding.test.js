// Every agency can work, and a new agency can get into customer matching:
// demo logins for all agencies, base area at sign-up, adding drivers, readiness checklist.
process.env.AUTH_RATE_LIMIT = '1000';
process.env.ESTIMATE_RATE_LIMIT = '1000';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const db = require('../src/db');
const { todayInDhaka } = require('../src/utils/estimateValidation');

const BASHUNDHARA = '00000000-0000-4000-8000-000000000106';
let server; let base; let admin; let customer;
const stamp = String(Date.now()).slice(-7);
const created = { users: [], agencies: [], bookings: [], estimates: [] };
let savedVehicles;

function addDays(days) {
  const d = new Date(`${todayInDhaka()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function login(identifier, password) {
  const r = await call('POST', '/api/auth/login', { body: { identifier, password } });
  assert.equal(r.status, 200, `${identifier}: ${JSON.stringify(r.body)}`);
  return r.body.token;
}
async function estimate(pickupArea, homeType = 'studio') {
  const r = await call('POST', '/api/estimates', { body: { pickupArea, dropoffArea: 'gulshan', homeType, pickupFloor: 1, dropoffFloor: 1, heavyItems: {} } });
  created.estimates.push(r.body.estimate.id);
  return r.body.estimate.id;
}
const match = async (estimateId, days) => (await call('GET', `/api/estimates/${estimateId}/agencies?date=${addDays(days)}`)).body;

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login('admin@movemate.com', 'Admin@1234');
  customer = await login('customer@movemate.com', 'Customer@1234');
  savedVehicles = (await db.query('SELECT id, status, current_lat, current_lng FROM vehicles WHERE agency_id = $1', [BASHUNDHARA])).rows;
});

after(async () => {
  await db.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [created.bookings]);
  await db.query('DELETE FROM estimates WHERE id = ANY($1::uuid[])', [created.estimates]);
  await db.query('DELETE FROM admin_actions WHERE target_id = ANY($1::uuid[]) OR target_id = ANY($2::uuid[])', [created.users, created.agencies]);
  await db.query('DELETE FROM vehicles WHERE agency_id = ANY($1::uuid[])', [created.agencies]);
  await db.query('DELETE FROM agency_staff WHERE agency_id = ANY($1::uuid[])', [created.agencies]);
  await db.query('DELETE FROM drivers WHERE user_id = ANY($1::uuid[])', [created.users]);
  await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [created.users]);
  await db.query('DELETE FROM agencies WHERE id = ANY($1::uuid[])', [created.agencies]);
  for (const v of savedVehicles) {
    await db.query('UPDATE vehicles SET status = $2, current_lat = $3, current_lng = $4 WHERE id = $1', [v.id, v.status, v.current_lat, v.current_lng]);
  }
  server.closeAllConnections?.();
  server.close();
  await db.pool.end();
});

describe('every demo agency can run a move', () => {
  test('each agency has a staff login and a verified driver', async () => {
    for (const slug of ['dhakapackers', 'quickshift', 'gulshan', 'oldtown', 'bashundhara', 'fastmove', 'savar']) {
      const t = await login(`${slug}@movemate.com`, 'Agency@1234');
      const fleet = await call('GET', '/api/agency/fleet', { token: t });
      assert.equal(fleet.status, 200);
      assert.ok(fleet.body.drivers.some((d) => d.verificationStatus === 'verified'), `${slug} has a driver`);
      await login(`driver.${slug}@movemate.com`, 'Driver@1234');
    }
  });

  test('a booking with Bashundhara Relocation is accepted, assigned and driven by its own team', async () => {
    const est = await estimate('bashundhara', 'two_bhk');
    const list = await match(est, 21);
    assert.ok(list.agencies.some((a) => a.id === BASHUNDHARA));
    const b = await call('POST', '/api/bookings', {
      token: customer,
      body: { estimateId: est, agencyId: BASHUNDHARA, moveDate: addDays(21), moveTime: '09:00', pickupAddress: 'TEST Road 5, Bashundhara R/A', dropoffAddress: 'TEST Road 4, Gulshan', contactPhone: '01711000002' },
    });
    assert.equal(b.status, 201, JSON.stringify(b.body));
    created.bookings.push(b.body.booking.id);
    const id = b.body.booking.id;
    await call('POST', `/api/bookings/${id}/pay`, { token: customer, body: { method: 'cash_on_delivery' } });

    const staff = await login('bashundhara@movemate.com', 'Agency@1234');
    const reqs = await call('GET', '/api/agency/requests?view=pending', { token: staff });
    assert.ok(reqs.body.requests.some((r) => r.id === id), 'the request reaches Bashundhara');
    assert.equal((await call('POST', `/api/agency/requests/${id}/accept`, { token: staff })).status, 200);
    const alloc = await call('GET', `/api/agency/requests/${id}/allocation`, { token: staff });
    const driver = alloc.body.drivers.find((d) => d.name === 'Habib Ullah');
    assert.ok(driver?.verified);
    assert.equal((await call('POST', `/api/agency/requests/${id}/assign`, { token: staff, body: { vehicleId: alloc.body.vehicles[0].id, driverId: driver.id } })).status, 200);
    const habib = await login('driver.bashundhara@movemate.com', 'Driver@1234');
    assert.equal((await call('POST', `/api/driver/jobs/${id}/accept`, { token: habib })).status, 200);
  });
});

describe('a new agency gets into customer matching', () => {
  let staff; let agencyId; let est;

  test('sign-up can set the base area; the agency starts pending and hidden', async () => {
    const r = await call('POST', '/api/auth/register', {
      body: { fullName: 'New Owner', email: `owner.${stamp}@example.com`, phone: `0171${stamp}`, password: 'Secret123', role: 'agency_staff', agencyName: `Tejgaon Movers ${stamp}`, baseArea: 'tejgaon' },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    created.users.push(r.body.user.id);
    staff = r.body.token;
    const dash = await call('GET', '/api/agency/dashboard', { token: staff });
    agencyId = dash.body.agency.id;
    created.agencies.push(agencyId);
    const steps = Object.fromEntries(dash.body.readiness.steps.map((s) => [s.key, s.done]));
    assert.deepEqual(steps, { verified: false, baseArea: true, vehicles: false, drivers: false });
    assert.equal(dash.body.readiness.ready, false);
    assert.equal((await call('POST', '/api/auth/register', {
      body: { fullName: 'X', email: `bad.${stamp}@example.com`, password: 'Secret123', role: 'agency_staff', agencyName: 'Bad Area', baseArea: 'mars' },
    })).status, 400);
  });

  test('after approval it is still hidden until it has a truck and a verified driver, and says why', async () => {
    assert.equal((await call('POST', `/api/admin/agencies/${agencyId}/verify`, { token: admin, body: { decision: 'approve' } })).status, 200);
    est = await estimate('tejgaon');
    const m = await match(est, 22);
    assert.ok(!m.agencies.some((a) => a.id === agencyId));
    assert.ok(m.excluded.notReady >= 1, 'counted as not set up yet');
    const adminView = await call('GET', '/api/admin/verifications?type=agency&status=verified', { token: admin });
    const item = adminView.body.items.find((a) => a.id === agencyId);
    assert.equal(item.readiness.ready, false);
  });

  test('the agency adds a truck and a driver; once the admin verifies the driver, customers see it', async () => {
    assert.equal((await call('POST', '/api/agency/vehicles', { token: staff, body: { plateNo: `DHA-METRO-T 15-${stamp.slice(-4)}`, type: 'mini_truck', capacityM3: 12 } })).status, 201);
    const bad = await call('POST', '/api/agency/drivers', { token: staff, body: { email: `drv.${stamp}@example.com`, fullName: 'D' } });
    assert.equal(bad.status, 400, 'new driver needs name, phone, licence and password');
    const d = await call('POST', '/api/agency/drivers', {
      token: staff,
      body: { fullName: 'Rafiq Islam', email: `drv.${stamp}@example.com`, phone: `0181${stamp}`, licenseNo: `DHA-DL-T-${stamp}`, password: 'Driver123' },
    });
    assert.equal(d.status, 201, JSON.stringify(d.body));
    created.users.push(d.body.driver.id);
    assert.equal(d.body.driver.verificationStatus, 'pending');
    const notes = await call('GET', '/api/notifications', { token: admin });
    assert.ok(notes.body.notifications.some((n) => n.title === 'Driver to verify' && n.message.includes('Rafiq Islam')));

    let dash = await call('GET', '/api/agency/dashboard', { token: staff });
    assert.equal(dash.body.readiness.steps.find((s) => s.key === 'drivers').done, false);
    assert.match(dash.body.readiness.steps.find((s) => s.key === 'drivers').hint, /waiting for MoveMate verification/);
    assert.ok(!(await match(est, 22)).agencies.some((a) => a.id === agencyId), 'unverified driver: still hidden');

    assert.equal((await call('POST', `/api/admin/drivers/${d.body.driver.id}/verify`, { token: admin, body: { decision: 'approve' } })).status, 200);
    dash = await call('GET', '/api/agency/dashboard', { token: staff });
    assert.equal(dash.body.readiness.ready, true);
    assert.ok((await match(est, 22)).agencies.some((a) => a.id === agencyId), 'now customers can choose it');
    await login(`drv.${stamp}@example.com`, 'Driver123');
  });

  test('a driver who signed up alone can be added by email, but only by one agency', async () => {
    const r = await call('POST', '/api/auth/register', {
      body: { fullName: 'Solo Driver', email: `solo.${stamp}@example.com`, phone: `0191${stamp}`, password: 'Secret123', role: 'driver', licenseNo: `DHA-DL-S-${stamp}` },
    });
    assert.equal(r.status, 201);
    created.users.push(r.body.user.id);
    const link = await call('POST', '/api/agency/drivers', { token: staff, body: { email: `solo.${stamp}@example.com` } });
    assert.equal(link.status, 201, JSON.stringify(link.body));
    assert.equal(link.body.linked, true);
    const fleet = await call('GET', '/api/agency/fleet', { token: staff });
    assert.ok(fleet.body.drivers.some((x) => x.name === 'Solo Driver'));
    const other = await login('gulshan@movemate.com', 'Agency@1234');
    assert.equal((await call('POST', '/api/agency/drivers', { token: other, body: { email: `solo.${stamp}@example.com` } })).status, 409);
    assert.equal((await call('POST', '/api/agency/drivers', { token: other, body: { email: 'customer@movemate.com' } })).status, 409, 'not a driver');
  });
});
