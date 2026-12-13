// Live GPS with Google Maps: phone GPS details, road route (Routes API polyline),
// live-traffic ETA, and the browser map settings. Google is replaced by a stand-in here.
process.env.AUTH_RATE_LIMIT = '1000';
process.env.ESTIMATE_RATE_LIMIT = '1000';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const db = require('../src/db');
const { todayInDhaka } = require('../src/utils/estimateValidation');

const SHIFTY = '00000000-0000-4000-8000-000000000101';
const MINI_1 = '00000000-0000-4000-8000-000000000201';
const KARIM = '00000000-0000-4000-8000-000000000004';
const POLYLINE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@'; // Google's documented example polyline

let server; let base; let staff; let customer; let karim;
let saved; const created = { bookings: [], estimates: [] };
const realFetch = global.fetch;
const googleCalls = [];

function addDays(days) {
  const d = new Date(`${todayInDhaka()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
async function call(method, path, { body, token } = {}) {
  const res = await realFetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function login(identifier, password) {
  return (await call('POST', '/api/auth/login', { body: { identifier, password } })).body.token;
}

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  staff = await login('agency@movemate.com', 'Agency@1234');
  customer = await login('customer@movemate.com', 'Customer@1234');
  karim = await login('driver@movemate.com', 'Driver@1234');
  saved = (await db.query('SELECT id, status, current_lat, current_lng FROM vehicles WHERE agency_id = $1', [SHIFTY])).rows;
  // Stand-in for the Google Routes API
  global.fetch = async (url, opts) => {
    if (String(url).startsWith('https://routes.googleapis.com/')) {
      googleCalls.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
      return { ok: true, status: 200, json: async () => ({ routes: [{ distanceMeters: 5400, duration: '1260s', polyline: { encodedPolyline: POLYLINE } }] }) };
    }
    return realFetch(url, opts);
  };
});

after(async () => {
  global.fetch = realFetch;
  delete process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.GOOGLE_MAPS_BROWSER_KEY;
  await db.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [created.bookings]);
  await db.query('DELETE FROM estimates WHERE id = ANY($1::uuid[])', [created.estimates]);
  for (const v of saved) {
    await db.query('UPDATE vehicles SET status = $2, current_lat = $3, current_lng = $4 WHERE id = $1', [v.id, v.status, v.current_lat, v.current_lng]);
  }
  server.closeAllConnections?.();
  server.close();
  await db.pool.end();
});

describe('live GPS on Google Maps', () => {
  let id;

  before(async () => {
    const est = await call('POST', '/api/estimates', {
      token: customer, body: { pickupArea: 'dhanmondi', dropoffArea: 'gulshan', homeType: 'one_bhk', pickupFloor: 1, dropoffFloor: 1, heavyItems: {} },
    });
    assert.equal(est.status, 201, JSON.stringify(est.body));
    created.estimates.push(est.body.estimate.id);
    const b = await call('POST', '/api/bookings', {
      token: customer,
      body: { estimateId: est.body.estimate.id, agencyId: SHIFTY, moveDate: addDays(28), moveTime: '11:00', pickupAddress: 'TEST House 12, Dhanmondi', dropoffAddress: 'TEST Road 4, Gulshan', contactPhone: '01711000002' },
    });
    assert.equal(b.status, 201, JSON.stringify(b.body));
    id = b.body.booking.id;
    created.bookings.push(id);
    await call('POST', `/api/bookings/${id}/pay`, { token: customer, body: { method: 'cash_on_delivery' } });
    await call('POST', `/api/agency/requests/${id}/accept`, { token: staff });
    await call('POST', `/api/agency/requests/${id}/assign`, { token: staff, body: { vehicleId: MINI_1, driverId: KARIM } });
    process.env.GOOGLE_MAPS_API_KEY = 'test-server-key';
    assert.equal((await call('POST', `/api/driver/jobs/${id}/accept`, { token: karim })).status, 200);
  });

  test('the phone sends its real GPS (heading, speed, accuracy) and the customer sees it', async () => {
    const r = await call('POST', `/api/driver/jobs/${id}/location`, {
      token: karim, body: { lat: 23.781234, lng: 90.401234, heading: 92.4, speed: 8.5, accuracy: 6.2, source: 'device' },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.gps, { lat: 23.781234, lng: 90.401234, heading: 92, speedKmh: 30.6, accuracyM: 6, source: 'device' });
    const t = (await call('GET', `/api/bookings/${id}/tracking`, { token: customer })).body.tracking;
    assert.equal(t.truck.lat, 23.781234);
    assert.equal(t.truck.heading, 92);
    assert.equal(t.truck.speedKmh, 30.6);
    assert.equal(t.truck.accuracyM, 6);
    assert.equal(t.truck.gpsSource, 'device');
  });

  test('the ETA and the road route come from Google with live traffic', async () => {
    const t = (await call('GET', `/api/bookings/${id}/tracking`, { token: customer })).body.tracking;
    assert.equal(t.eta.source, 'google');
    assert.equal(t.eta.minutes, 21);
    assert.equal(t.eta.distanceKm, 5.4);
    assert.deepEqual(t.route, { polyline: POLYLINE, source: 'google' });
    const last = googleCalls.at(-1);
    assert.equal(last.body.routingPreference, 'TRAFFIC_AWARE');
    assert.match(last.headers['X-Goog-FieldMask'], /routes\.polyline\.encodedPolyline/);
    assert.equal(last.headers['X-Goog-Api-Key'], 'test-server-key');
    assert.equal(last.body.origin.location.latLng.latitude, 23.781234, 'route starts at the truck');
  });

  test('positions every 5 s do not call Google every time (at most every 20 s per trip)', async () => {
    const before_ = googleCalls.length;
    const r = await call('POST', `/api/driver/jobs/${id}/location`, { token: karim, body: { lat: 23.7805, lng: 90.4005, heading: 400, speed: -3 } });
    assert.equal(r.status, 200);
    assert.equal(googleCalls.length, before_, 'no new Google call within 20 s');
    assert.equal(r.body.gps.heading, null, 'impossible values are ignored, not saved');
    assert.equal(r.body.gps.speedKmh, null);
    const t = (await call('GET', `/api/bookings/${id}/tracking`, { token: customer })).body.tracking;
    assert.equal(t.truck.lat, 23.7805, 'the truck still moves on the map');
    assert.equal(t.route.polyline, POLYLINE, 'the last road route is kept');
  });

  test('a status change recalculates the route straight away', async () => {
    const before_ = googleCalls.length;
    await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status: 'arrived_at_pickup' } });
    await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status: 'in_transit' } });
    assert.ok(googleCalls.length > before_);
    const t = (await call('GET', `/api/bookings/${id}/tracking`, { token: customer })).body.tracking;
    assert.equal(t.target, 'dropoff');
    assert.equal(googleCalls.at(-1).body.destination.location.latLng.latitude, t.dropoff.lat);
  });

  test('the web app gets a browser key only when one is set (never the server key)', async () => {
    const realBrowserKey = process.env.GOOGLE_MAPS_BROWSER_KEY; // ignore the key in .env for this test
    delete process.env.GOOGLE_MAPS_BROWSER_KEY;
    let c = (await call('GET', '/api/maps/config', { token: customer })).body;
    assert.equal(c.provider, 'osm');
    assert.equal(c.browserKey, null);
    assert.equal(c.trafficEta, true);
    process.env.GOOGLE_MAPS_BROWSER_KEY = 'test-browser-key';
    c = (await call('GET', '/api/maps/config', { token: customer })).body;
    assert.equal(c.provider, 'google');
    assert.equal(c.browserKey, 'test-browser-key');
    assert.equal(c.mapId, 'DEMO_MAP_ID');
    assert.ok(!JSON.stringify(c).includes('test-server-key'));
    assert.equal((await call('GET', '/api/maps/config')).status, 401);
    if (realBrowserKey) process.env.GOOGLE_MAPS_BROWSER_KEY = realBrowserKey;
  });
});
