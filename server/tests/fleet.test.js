// Sprint 4 tests: agency profile & fleet (PB-08), nearest vehicle allocation (PB-09).
// Run after "npm run db:setup":   npm test
process.env.AUTH_RATE_LIMIT = '1000';
process.env.ESTIMATE_RATE_LIMIT = '1000';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { signUp } = require('./helpers');
const db = require('../src/db');
const { todayInDhaka } = require('../src/utils/estimateValidation');

const SHIFTY = '00000000-0000-4000-8000-000000000101';
const MINI_1 = '00000000-0000-4000-8000-000000000201';
const MINI_2 = '00000000-0000-4000-8000-000000000202';
const LARGE_MAINT = '00000000-0000-4000-8000-000000000203';
const KARIM = '00000000-0000-4000-8000-000000000004';
const JAMAL = '00000000-0000-4000-8000-000000000005';

let server; let base;
let staff; let customer; let karim; let jamal;
let originalProfile;
const created = { bookings: [], estimates: [], vehicles: [], docs: [] };
const stamp = Date.now();

function addDays(days) {
  const d = new Date(`${todayInDhaka()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const DAY = addDays(20);

async function call(method, path, { body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()), type };
}
async function login(identifier, password) {
  const r = await call('POST', '/api/auth/login', { body: { identifier, password } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.token;
}
async function newEstimate(homeType = 'one_bhk') {
  const r = await call('POST', '/api/estimates', {
    token: customer, body: { pickupArea: 'dhanmondi', dropoffArea: 'gulshan', homeType, pickupFloor: 1, dropoffFloor: 1, heavyItems: {} },
  });
  created.estimates.push(r.body.estimate.id);
  return r.body.estimate;
}
/** A booking with Shifty Movers that is accepted and paid (cash on delivery): ready for a truck. */
async function readyBooking(moveTime = '09:00', date = DAY) {
  const est = await newEstimate();
  const b = await call('POST', '/api/bookings', {
    token: customer,
    body: { estimateId: est.id, agencyId: SHIFTY, moveDate: date, moveTime, pickupAddress: 'TEST Road 5, Dhanmondi', dropoffAddress: 'TEST Road 4, Gulshan', contactPhone: '01711000002' },
  });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  created.bookings.push(b.body.booking.id);
  const id = b.body.booking.id;
  await call('POST', `/api/bookings/${id}/pay`, { token: customer, body: { method: 'cash_on_delivery' } });
  await call('POST', `/api/agency/requests/${id}/accept`, { token: staff });
  return id;
}

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  staff = await login('agency@movemate.com', 'Agency@1234');
  customer = await login('customer@movemate.com', 'Customer@1234');
  karim = await login('driver@movemate.com', 'Driver@1234');
  jamal = await login('driver2@movemate.com', 'Driver@1234');
  originalProfile = (await call('GET', '/api/agency/profile', { token: staff })).body.profile;
});

after(async () => {
  await db.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [created.bookings]);
  await db.query('DELETE FROM estimates WHERE id = ANY($1::uuid[])', [created.estimates]);
  await db.query('DELETE FROM vehicles WHERE id = ANY($1::uuid[])', [created.vehicles]);
  await db.query('DELETE FROM agency_documents WHERE id = ANY($1::uuid[])', [created.docs]);
  await db.query(
    `UPDATE agencies SET name = $2, phone = $3, address = $4, service_areas = $5, crew_available = $6, trade_licence_url = NULL WHERE id = $1`,
    [SHIFTY, originalProfile.name, originalProfile.phone, originalProfile.address, originalProfile.serviceAreas, originalProfile.crewAvailable],
  );
  await db.query("UPDATE vehicles SET status = 'available' WHERE id = $1", [MINI_1]);
  await db.query("UPDATE vehicles SET status = 'on_job' WHERE id = $1", [MINI_2]);
  await db.query("DELETE FROM users WHERE email LIKE 'test.%@example.com'");
  await db.query("DELETE FROM agencies WHERE name = 'Test Movers Sprint4'");
  server.close();
  await db.pool.end();
});

describe('agency profile & documents (PB-08)', () => {
  test('staff can read and edit name, contact and service areas; status is shown', async () => {
    const r = await call('PATCH', '/api/agency/profile', {
      token: staff, body: { name: 'Shifty Movers Ltd. (Test)', phone: '01799000111', serviceAreas: ['Dhaka South', 'Keraniganj'] },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.profile.name, 'Shifty Movers Ltd. (Test)');
    assert.equal(r.body.profile.phone, '+8801799000111');
    assert.deepEqual(r.body.profile.serviceAreas, ['Dhaka South', 'Keraniganj']);
    assert.equal(r.body.profile.verificationStatus, 'verified');
  });

  test('invalid profile values are rejected; other roles are blocked', async () => {
    const r = await call('PATCH', '/api/agency/profile', { token: staff, body: { name: 'X', serviceAreas: ['Mars'], baseArea: 'nowhere' } });
    assert.equal(r.status, 400);
    for (const f of ['name', 'serviceAreas', 'baseArea']) assert.ok(r.body.fields[f], f);
    assert.equal((await call('GET', '/api/agency/profile', { token: customer })).status, 403);
  });

  test('a trade licence can be uploaded and downloaded again', async () => {
    const pdf = Buffer.from('%PDF-1.4\n% MoveMate test licence\n');
    const r = await call('POST', '/api/agency/documents', {
      token: staff, body: { fileName: 'trade_licence.pdf', mimeType: 'application/pdf', dataBase64: pdf.toString('base64') },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    created.docs.push(r.body.document.id);
    const profile = (await call('GET', '/api/agency/profile', { token: staff })).body.profile;
    assert.equal(profile.documents[0].fileName, 'trade_licence.pdf');
    const file = await call('GET', `/api/agency/documents/${r.body.document.id}/file`, { token: staff });
    assert.equal(file.status, 200);
    assert.ok(file.type.includes('application/pdf'));
    assert.deepEqual(file.body, pdf);
    // Another agency cannot open it.
    const other = await signUp(call, {
      body: { fullName: 'Test Staff4', email: `test.staff4.${stamp}@example.com`, password: 'Secret123', role: 'agency_staff', agencyName: 'Test Movers Sprint4' },
    });
    assert.equal((await call('GET', `/api/agency/documents/${r.body.document.id}/file`, { token: other.body.token })).status, 404);
  });

  test('only PDF, JPG or PNG files are accepted', async () => {
    const r = await call('POST', '/api/agency/documents', {
      token: staff, body: { fileName: 'virus.exe', mimeType: 'application/x-msdownload', dataBase64: 'TVqQAAMAAAAEAAAA' },
    });
    assert.equal(r.status, 400);
  });
});

describe('fleet & crew (PB-08)', () => {
  test('a vehicle can be added with type, plate and capacity', async () => {
    const r = await call('POST', '/api/agency/vehicles', {
      token: staff, body: { plateNo: `test-11-${String(stamp).slice(-4)}`, type: 'pickup', capacityM3: 7 },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    created.vehicles.push(r.body.vehicle.id);
    assert.equal(r.body.vehicle.plateNo, `TEST-11-${String(stamp).slice(-4)}`);
    assert.equal(r.body.vehicle.status, 'available');
    assert.ok(r.body.vehicle.location, 'new trucks start at the agency base');
    const fleet = await call('GET', '/api/agency/fleet', { token: staff });
    assert.ok(fleet.body.vehicles.some((v) => v.id === r.body.vehicle.id));
    assert.ok(fleet.body.drivers.length >= 2);
  });

  test('duplicate plates and bad values are rejected', async () => {
    const dup = await call('POST', '/api/agency/vehicles', { token: staff, body: { plateNo: 'DHA-METRO-T 11-2345', type: 'mini_truck', capacityM3: 12 } });
    assert.equal(dup.status, 409);
    const bad = await call('POST', '/api/agency/vehicles', { token: staff, body: { plateNo: '1', type: 'rocket', capacityM3: 0 } });
    assert.equal(bad.status, 400);
    for (const f of ['plateNo', 'type', 'capacityM3']) assert.ok(bad.body.fields[f], f);
  });

  test('crew count can be updated', async () => {
    const r = await call('PATCH', '/api/agency/crew', { token: staff, body: { crewAvailable: 12 } });
    assert.equal(r.status, 200);
    assert.equal((await call('GET', '/api/agency/fleet', { token: staff })).body.crewAvailable, 12);
  });

  test('status changes reach customer matching immediately (within 1 minute)', async () => {
    const est = await newEstimate(); // 1 BHK -> needs a 12 m3 truck; Shifty has two
    const date = addDays(22);
    const shiftyListed = async () => (await call('GET', `/api/estimates/${est.id}/agencies?date=${date}`)).body.agencies.some((a) => a.id === SHIFTY);
    assert.equal(await shiftyListed(), true);

    for (const id of [MINI_1, MINI_2]) {
      const r = await call('PATCH', `/api/agency/vehicles/${id}`, { token: staff, body: { status: 'maintenance' } });
      assert.equal(r.status, 200);
    }
    assert.equal(await shiftyListed(), false, 'no free truck -> hidden from customers');

    await call('PATCH', `/api/agency/vehicles/${MINI_1}`, { token: staff, body: { status: 'available' } });
    assert.equal(await shiftyListed(), true, 'truck back -> offered again');
    await call('PATCH', `/api/agency/vehicles/${MINI_2}`, { token: staff, body: { status: 'on_job' } });
  });

  test("an agency cannot change another agency's vehicle", async () => {
    const other = await login(`test.staff4.${stamp}@example.com`, 'Secret123');
    const r = await call('PATCH', `/api/agency/vehicles/${MINI_1}`, { token: other, body: { status: 'maintenance' } });
    assert.equal(r.status, 404);
  });
});

describe('nearest vehicle allocation (PB-09)', () => {
  let bookingId;

  before(async () => {
    bookingId = await readyBooking('09:00');
  });

  test('only big-enough, free vehicles are suggested, nearest (by ETA) first', async () => {
    const r = await call('GET', `/api/agency/requests/${bookingId}/allocation`, { token: staff });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const ids = r.body.vehicles.map((v) => v.id);
    assert.ok(ids.includes(MINI_1) && ids.includes(MINI_2));
    assert.ok(!ids.includes(LARGE_MAINT), 'truck in maintenance is not offered');
    assert.ok(r.body.vehicles.every((v) => v.capacityM3 >= r.body.neededCapacity));
    assert.ok(r.body.hidden.tooSmall >= 1, 'the 7 m3 pickup added earlier is too small for a 1 BHK');
    for (let i = 1; i < r.body.vehicles.length; i += 1) assert.ok(r.body.vehicles[i - 1].etaMin <= r.body.vehicles[i].etaMin);
    assert.equal(r.body.vehicles[0].nearest, true);
    assert.ok(['google', 'estimated'].includes(r.body.vehicles[0].source));
    assert.deepEqual(r.body.drivers.map((d) => d.id).sort(), [KARIM, JAMAL].sort());
  });

  test('a booking must be accepted and confirmed before a truck is assigned', async () => {
    const est = await newEstimate();
    const b = await call('POST', '/api/bookings', {
      token: customer,
      body: { estimateId: est.id, agencyId: SHIFTY, moveDate: DAY, moveTime: '16:00', pickupAddress: 'TEST Road 5, Dhanmondi', dropoffAddress: 'TEST Road 4, Gulshan', contactPhone: '01711000002' },
    });
    assert.equal(b.status, 201, JSON.stringify(b.body));
    assert.equal((await call('GET', `/api/agency/requests/${b.body.booking.id}/allocation`, { token: staff })).status, 409);
    // Remove it again: an unpaid booking still holds one of Shifty's two trucks for that day.
    await db.query('DELETE FROM bookings WHERE id = $1', [b.body.booking.id]);
  });

  test('assigning saves truck & driver and notifies the driver and customer', async () => {
    const r = await call('POST', `/api/agency/requests/${bookingId}/assign`, { token: staff, body: { vehicleId: MINI_1, driverId: KARIM } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.booking.assignment.vehicle.id, MINI_1);
    assert.equal(r.body.booking.assignment.driver.name, 'Karim Hossain');

    const n = await call('GET', '/api/notifications', { token: karim });
    assert.ok(n.body.notifications.some((x) => x.bookingId === bookingId && x.title.startsWith('New job')));
    const jobs = await call('GET', '/api/driver/jobs', { token: karim });
    assert.ok(jobs.body.jobs.some((j) => j.id === bookingId && j.vehiclePlate === 'DHA-METRO-T 11-2345'));
    const c = await call('GET', '/api/notifications', { token: customer });
    assert.ok(c.body.notifications.some((x) => x.bookingId === bookingId && x.title.startsWith('Truck assigned')));
    const mine = await call('GET', `/api/bookings/${bookingId}`, { token: customer });
    assert.equal(mine.body.booking.assignment.vehicle.plateNo, 'DHA-METRO-T 11-2345');
  });

  test('the same truck or driver cannot be double-booked on one day', async () => {
    const second = await readyBooking('13:00');
    const sameTruck = await call('POST', `/api/agency/requests/${second}/assign`, { token: staff, body: { vehicleId: MINI_1, driverId: JAMAL } });
    assert.equal(sameTruck.status, 409);
    const sameDriver = await call('POST', `/api/agency/requests/${second}/assign`, { token: staff, body: { vehicleId: MINI_2, driverId: KARIM } });
    assert.equal(sameDriver.status, 409);
    const ok = await call('POST', `/api/agency/requests/${second}/assign`, { token: staff, body: { vehicleId: MINI_2, driverId: JAMAL } });
    assert.equal(ok.status, 200);
  });

  test('reassigning a driver notifies the new and the previous driver', async () => {
    await db.query('UPDATE bookings SET driver_id = NULL, vehicle_id = NULL WHERE id = $1', [created.bookings[created.bookings.length - 1]]);
    const r = await call('POST', `/api/agency/requests/${bookingId}/assign`, { token: staff, body: { vehicleId: MINI_2, driverId: JAMAL } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const forKarim = await call('GET', '/api/notifications', { token: karim });
    assert.ok(forKarim.body.notifications.some((x) => x.bookingId === bookingId && x.title.includes('reassigned')));
    const forJamal = await call('GET', '/api/notifications', { token: jamal });
    assert.ok(forJamal.body.notifications.some((x) => x.bookingId === bookingId && x.title.startsWith('New job')));
  });

  test('another agency cannot see the allocation', async () => {
    const other = await login(`test.staff4.${stamp}@example.com`, 'Secret123');
    assert.equal((await call('GET', `/api/agency/requests/${bookingId}/allocation`, { token: other })).status, 404);
  });
});
