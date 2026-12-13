// Sprint 2 tests: pricing rules (PB-02), vehicle & crew (PB-03), agency matching (PB-04).
// Run after "npm run db:setup":   npm test
process.env.AUTH_RATE_LIMIT = '1000';
process.env.ESTIMATE_RATE_LIMIT = '1000';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const db = require('../src/db');
const { buildEstimate, recommendVehicle, recommendCrew } = require('../src/services/pricing');
const { normalise } = require('../src/services/matching');
const { todayInDhaka } = require('../src/utils/estimateValidation');

let server;
let base;
const createdEstimates = [];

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
  return { status: res.status, body: await res.json() };
}

const MOVE = {
  pickupArea: 'dhanmondi', pickupAddress: 'TEST House 12, Road 5', pickupFloor: 2, pickupHasLift: false,
  dropoffArea: 'bashundhara', dropoffAddress: 'TEST Block C', dropoffFloor: 5, dropoffHasLift: true,
  homeType: 'two_bhk', heavyItems: { fridge: 1, sofa: 1, wardrobe: 1 },
};

async function estimate(overrides = {}, token) {
  const r = await call('POST', '/api/estimates', { body: { ...MOVE, ...overrides }, token });
  if (r.status === 201) createdEstimates.push(r.body.estimate.id);
  return r;
}

// Fast Move Co. is the demo's unverified agency. An admin may have approved it on this
// database, so the tests set it to pending themselves and restore it afterwards.
const FAST_MOVE = '00000000-0000-4000-8000-000000000107';
let fastMoveStatus;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  fastMoveStatus = (await db.query('SELECT verification_status FROM agencies WHERE id = $1', [FAST_MOVE])).rows[0]?.verification_status;
  await db.query("UPDATE agencies SET verification_status = 'pending' WHERE id = $1", [FAST_MOVE]);
});

after(async () => {
  if (fastMoveStatus) await db.query('UPDATE agencies SET verification_status = $2::verification_status WHERE id = $1', [FAST_MOVE, fastMoveStatus]);
  if (createdEstimates.length) {
    await db.query('DELETE FROM bookings WHERE estimate_id = ANY($1::uuid[])', [createdEstimates]);
    await db.query('DELETE FROM estimates WHERE id = ANY($1::uuid[])', [createdEstimates]);
  }
  server.close();
  await db.pool.end();
});

// ---------------------------------------------------------------- unit tests
describe('pricing rules', () => {
  const input = {
    homeType: 'two_bhk', heavyItems: { fridge: 1, sofa: 1 }, distanceKm: 8,
    pickup: { floor: 1, hasLift: false }, dropoff: { floor: 0, hasLift: false },
  };

  test('identical inputs always give the same estimate', () => {
    assert.deepEqual(buildEstimate(input), buildEstimate(input));
  });

  test('breakdown adds up to the subtotal and the range brackets it', () => {
    const e = buildEstimate(input);
    const sum = e.breakdown.reduce((s, l) => s + l.amount, 0);
    assert.equal(sum, e.subtotal);
    assert.ok(e.price.min < e.subtotal && e.subtotal < e.price.max);
    assert.deepEqual(e.breakdown.map((l) => l.key), ['base', 'distance', 'load', 'crew', 'heavy', 'floors']);
  });

  test('longer distance costs more', () => {
    const near = buildEstimate({ ...input, distanceKm: 3 });
    const far = buildEstimate({ ...input, distanceKm: 25 });
    assert.ok(far.price.min > near.price.min);
  });

  test('the smallest vehicle that fits is chosen', () => {
    assert.equal(recommendVehicle(5).type, 'pickup');
    assert.equal(recommendVehicle(7).type, 'pickup');
    assert.equal(recommendVehicle(7.1).type, 'mini_truck');
    assert.equal(recommendVehicle(19).type, 'medium_truck');
    assert.equal(recommendVehicle(28).type, 'large_truck');
    const huge = recommendVehicle(40);
    assert.equal(huge.type, 'large_truck');
    assert.equal(huge.count, 2);
  });

  test('crew grows with heavy items and stairs, capped at 6', () => {
    const flat = { floor: 0, hasLift: false };
    assert.equal(recommendCrew('two_bhk', 0, flat, flat).size, 3);
    assert.equal(recommendCrew('two_bhk', 3, flat, flat).size, 4);
    assert.equal(recommendCrew('two_bhk', 0, { floor: 4, hasLift: false }, flat).size, 4);
    assert.equal(recommendCrew('two_bhk', 0, { floor: 4, hasLift: true }, flat).size, 3);
    assert.equal(recommendCrew('three_bhk_plus', 12, { floor: 6, hasLift: false }, flat).size, 6);
  });

  test('normalise ranks values 0..1', () => {
    assert.deepEqual(normalise([1, 2, 3], true), [0, 0.5, 1]);
    assert.deepEqual(normalise([1, 2, 3], false), [1, 0.5, 0]);
    assert.deepEqual(normalise([5, 5], true), [1, 1]);
  });
});

// ---------------------------------------------------------------- API tests
describe('estimate API (PB-02, PB-03)', () => {
  test('catalog lists areas, home sizes and heavy items', async () => {
    const r = await call('GET', '/api/catalog');
    assert.equal(r.status, 200);
    assert.ok(r.body.areas.length >= 25);
    assert.deepEqual(r.body.homeTypes.map((h) => h.id), ['studio', 'one_bhk', 'two_bhk', 'three_bhk_plus', 'office']);
    assert.ok(r.body.heavyItems.some((i) => i.id === 'fridge'));
  });

  test('a guest gets an estimate without logging in, within 5 seconds', async () => {
    const r = await estimate();
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const e = r.body.estimate;
    assert.ok(e.price.min > 0 && e.price.min < e.price.max);
    assert.equal(e.price.currency, 'BDT');
    assert.equal(e.vehicle.type, 'medium_truck');
    assert.equal(e.crew.size, 4);
    assert.ok(e.reason.some((line) => line.includes('heavy items')));
    assert.equal(e.breakdown.length, 6);
    assert.ok(e.route.distanceKm > 0);
    assert.ok(e.computedInMs < 5000);
  });

  test('the same move details give the same price', async () => {
    const a = (await estimate()).body.estimate;
    const b = (await estimate()).body.estimate;
    assert.deepEqual(a.price, b.price);
    assert.deepEqual(a.breakdown, b.breakdown);
  });

  test('home size drives the vehicle choice', async () => {
    const studio = (await estimate({ homeType: 'studio', heavyItems: {} })).body.estimate;
    const big = (await estimate({ homeType: 'three_bhk_plus', heavyItems: {} })).body.estimate;
    assert.equal(studio.vehicle.type, 'pickup');
    assert.equal(big.vehicle.type, 'large_truck');
    assert.ok(big.price.min > studio.price.max);
  });

  test('a logged-in customer’s estimate is saved to their account', async () => {
    const login = await call('POST', '/api/auth/login', { body: { identifier: 'customer@movemate.com', password: 'Customer@1234' } });
    const r = await estimate({}, login.body.token);
    const { rows } = await db.query('SELECT customer_id FROM estimates WHERE id = $1', [r.body.estimate.id]);
    assert.equal(rows[0].customer_id, login.body.user.id);
  });

  test('invalid move details are rejected with field errors', async () => {
    const r = await estimate({ pickupArea: 'mars', homeType: 'castle', pickupFloor: -1, heavyItems: { spaceship: 1 } });
    assert.equal(r.status, 400);
    for (const f of ['pickupArea', 'homeType', 'pickupFloor', 'heavyItems']) assert.ok(r.body.fields[f], f);
  });

  test('a saved estimate can be fetched again; unknown ids give 404', async () => {
    const created = (await estimate()).body.estimate;
    const r = await call('GET', `/api/estimates/${created.id}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.estimate.price, created.price);
    assert.equal((await call('GET', '/api/estimates/not-a-uuid')).status, 404);
    assert.equal((await call('GET', '/api/estimates/00000000-0000-4000-8000-00000000ffff')).status, 404);
  });
});

describe('agency matching API (PB-04)', () => {
  let est;
  const date = addDays(3);

  before(async () => {
    est = (await estimate()).body.estimate; // 2 BHK -> medium truck (20 m3)
  });

  test('lists only verified agencies with a big-enough free vehicle', async () => {
    const r = await call('GET', `/api/estimates/${est.id}/agencies?date=${date}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const names = r.body.agencies.map((a) => a.name);
    assert.ok(names.length >= 3);
    assert.ok(!names.includes('Fast Move Co.'), 'unverified agency must be hidden');
    assert.ok(!names.includes('Savar Cargo Movers'), 'agency with no free vehicle must be hidden');
    // Shifty Movers only has mini trucks free; a 2 BHK needs a medium truck.
    assert.ok(!names.includes('Shifty Movers Ltd.'));
    assert.ok(r.body.excluded.unverified >= 1);
    assert.ok(r.body.excluded.noFreeVehicle >= 2);
  });

  test('exactly one Best Match, ranked first by default', async () => {
    const { agencies } = (await call('GET', `/api/estimates/${est.id}/agencies?date=${date}`)).body;
    assert.equal(agencies.filter((a) => a.bestMatch).length, 1);
    assert.equal(agencies[0].bestMatch, true);
    for (let i = 1; i < agencies.length; i += 1) assert.ok(agencies[i - 1].score >= agencies[i].score);
  });

  test('the list can be re-sorted by price, rating or distance', async () => {
    const get = async (sort) => (await call('GET', `/api/estimates/${est.id}/agencies?date=${date}&sort=${sort}`)).body.agencies;
    const byPrice = await get('price');
    const byRating = await get('rating');
    const byDistance = await get('distance');
    for (let i = 1; i < byPrice.length; i += 1) assert.ok(byPrice[i - 1].price <= byPrice[i].price);
    for (let i = 1; i < byRating.length; i += 1) assert.ok(byRating[i - 1].rating >= byRating[i].rating);
    for (let i = 1; i < byDistance.length; i += 1) assert.ok(byDistance[i - 1].distanceKm <= byDistance[i].distanceKm);
    assert.equal(byPrice.filter((a) => a.bestMatch).length, 1);
  });

  test('a vehicle already booked on that date is not counted as free', async () => {
    // Very large move: needs 2 trucks of at least half the load each.
    const big = (await estimate({ homeType: 'three_bhk_plus', heavyItems: { piano: 1, wardrobe: 3, sofa: 2 } })).body.estimate;
    assert.equal(big.vehicle.count, 2);
    const names = async (d) => (await call('GET', `/api/estimates/${big.id}/agencies?date=${d}`)).body.agencies.map((a) => a.name);

    assert.ok((await names(date)).includes('Bashundhara Relocation'));

    // Book two of Bashundhara Relocation's three trucks on that date.
    const customer = await db.query("SELECT id FROM users WHERE email = 'customer@movemate.com'");
    for (const vehicleId of ['00000000-0000-4000-8000-000000000251', '00000000-0000-4000-8000-000000000252']) {
      await db.query(
        `INSERT INTO bookings (customer_id, agency_id, estimate_id, vehicle_id, pickup_address, dropoff_address, move_date, contact_phone, status)
         VALUES ($1, '00000000-0000-4000-8000-000000000106', $2, $3, 'TEST', 'TEST', $4::date + time '10:00', '+8801700000002', 'confirmed')`,
        [customer.rows[0].id, big.id, vehicleId, date],
      );
    }
    assert.ok(!(await names(date)).includes('Bashundhara Relocation'), 'only one truck left that day');
    assert.ok((await names(addDays(4))).includes('Bashundhara Relocation'), 'free again the next day');
  });

  test('past or badly formatted dates are rejected', async () => {
    assert.equal((await call('GET', `/api/estimates/${est.id}/agencies?date=${addDays(-1)}`)).status, 400);
    assert.equal((await call('GET', `/api/estimates/${est.id}/agencies?date=21-11-2026`)).status, 400);
    assert.equal((await call('GET', `/api/estimates/${est.id}/agencies`)).status, 400);
  });
});
