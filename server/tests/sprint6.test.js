// Sprint 6 tests: digital invoice & PDF (PB-13), rate & review (PB-14),
// admin verification, users & reports (PB-15) and security hardening (EN-03).
process.env.AUTH_RATE_LIMIT = '1000';
process.env.ESTIMATE_RATE_LIMIT = '1000';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { signUp } = require('./helpers');
const db = require('../src/db');
const adminRoutes = require('../src/routes/admin');
const { todayInDhaka } = require('../src/utils/estimateValidation');

const SHIFTY = '00000000-0000-4000-8000-000000000101';
const FAST_MOVE = '00000000-0000-4000-8000-000000000107';
const MINI_1 = '00000000-0000-4000-8000-000000000201';
const KARIM = '00000000-0000-4000-8000-000000000004';
const JAMAL = '00000000-0000-4000-8000-000000000005';

let server; let base;
let admin; let staff; let customer; let karim; let other;
let savedShifty; let savedVehicles; let savedFastMove;
const created = { bookings: [], estimates: [], users: [] };
const stamp = Date.now();

function addDays(days) {
  const d = new Date(`${todayInDhaka()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
async function call(method, path, { body, token, raw } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
}
async function login(identifier, password) {
  const r = await call('POST', '/api/auth/login', { body: { identifier, password } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.token;
}
async function registerCustomer(name) {
  const n = String(stamp + created.users.length).slice(-8);
  const r = await signUp(call, {
    body: { fullName: name, email: `s6.${n}@example.com`, phone: `019${n}`, password: 'Secret123' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  created.users.push(r.body.user.id);
  return { token: r.body.token, id: r.body.user.id, email: `s6.${n}@example.com` };
}
/** A booking with Shifty, paid by card, driven by Karim; `complete` runs it to "Completed". */
async function booking(days, { complete = true, pay = 'card' } = {}) {
  const est = await call('POST', '/api/estimates', {
    token: customer, body: { pickupArea: 'dhanmondi', dropoffArea: 'gulshan', homeType: 'one_bhk', pickupFloor: 3, dropoffFloor: 1, heavyItems: { fridge: 1 } },
  });
  created.estimates.push(est.body.estimate.id);
  const b = await call('POST', '/api/bookings', {
    token: customer,
    body: { estimateId: est.body.estimate.id, agencyId: SHIFTY, moveDate: addDays(days), moveTime: '10:00', pickupAddress: 'TEST House 12, Dhanmondi', dropoffAddress: 'TEST Road 4, Gulshan', contactPhone: '01711000002' },
  });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const id = b.body.booking.id;
  created.bookings.push(id);
  const payBody = pay === 'card'
    ? { method: 'card', cardNumber: '4242424242424242', expiry: '12/30', cvc: '123', cardName: 'Rahim Uddin' }
    : { method: 'cash_on_delivery' };
  const p = await call('POST', `/api/bookings/${id}/pay`, { token: customer, body: payBody });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  await call('POST', `/api/agency/requests/${id}/accept`, { token: staff });
  const a = await call('POST', `/api/agency/requests/${id}/assign`, { token: staff, body: { vehicleId: MINI_1, driverId: KARIM } });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  if (complete) {
    assert.equal((await call('POST', `/api/driver/jobs/${id}/accept`, { token: karim })).status, 200);
    for (const status of ['arrived_at_pickup', 'in_transit', 'completed']) {
      const r = await call('POST', `/api/driver/jobs/${id}/status`, { token: karim, body: { status } });
      assert.equal(r.status, 200, JSON.stringify(r.body));
    }
  }
  return id;
}

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login('admin@movemate.com', 'Admin@1234');
  staff = await login('agency@movemate.com', 'Agency@1234');
  customer = await login('customer@movemate.com', 'Customer@1234');
  karim = await login('driver@movemate.com', 'Driver@1234');
  other = await registerCustomer('Other Customer');
  savedShifty = (await db.query('SELECT rating, rating_count FROM agencies WHERE id = $1', [SHIFTY])).rows[0];
  // Fast Move Co. starts as the pending agency in these tests, whatever an admin did before.
  savedFastMove = (await db.query('SELECT verification_status, verification_note, verified_at, verified_by FROM agencies WHERE id = $1', [FAST_MOVE])).rows[0];
  await db.query("UPDATE agencies SET verification_status = 'pending', verification_note = NULL WHERE id = $1", [FAST_MOVE]);
  savedVehicles = (await db.query('SELECT id, status, current_lat, current_lng FROM vehicles WHERE agency_id = $1', [SHIFTY])).rows;
});

after(async () => {
  await db.query('DELETE FROM bookings WHERE id = ANY($1::uuid[])', [created.bookings]);
  await db.query('DELETE FROM estimates WHERE id = ANY($1::uuid[])', [created.estimates]);
  await db.query('DELETE FROM admin_actions WHERE target_id = ANY($1::uuid[]) OR target_id = $2 OR target_id = $3', [created.users, FAST_MOVE, JAMAL]);
  await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [created.users]);
  await db.query('UPDATE agencies SET rating = $2, rating_count = $3 WHERE id = $1', [SHIFTY, savedShifty.rating, savedShifty.rating_count]);
  await db.query(
    'UPDATE agencies SET verification_status = $2::verification_status, verification_note = $3, verified_at = $4, verified_by = $5 WHERE id = $1',
    [FAST_MOVE, savedFastMove.verification_status, savedFastMove.verification_note, savedFastMove.verified_at, savedFastMove.verified_by],
  );
  await db.query("UPDATE drivers SET verification_status = 'verified', verification_note = NULL WHERE user_id = $1", [JAMAL]);
  for (const v of savedVehicles) {
    await db.query('UPDATE vehicles SET status = $2, current_lat = $3, current_lng = $4 WHERE id = $1', [v.id, v.status, v.current_lat, v.current_lng]);
  }
  server.closeAllConnections?.();
  server.close();
  await db.pool.end();
});

describe('digital invoice (PB-13)', () => {
  let id;
  let unfinished;
  before(async () => {
    id = await booking(30);
    unfinished = await booking(31, { complete: false, pay: 'cash' });
  });

  test('there is no invoice before the move is completed', async () => {
    const r = await call('GET', `/api/bookings/${unfinished}/invoice`, { token: customer });
    assert.equal(r.status, 409);
  });

  test('the invoice shows itemised charges, advance paid and balance', async () => {
    const r = await call('GET', `/api/bookings/${id}/invoice`, { token: customer });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const inv = r.body.invoice;
    assert.match(inv.invoiceNo, /^INV-/);
    assert.ok(inv.lineItems.length >= 3, 'itemised');
    assert.equal(inv.lineItems.reduce((s, l) => s + l.amount, 0), Math.round(inv.total));
    assert.ok(inv.advancePaid > 0, 'card advance was paid');
    assert.equal(inv.balanceDue, Math.round((inv.total - inv.advancePaid) * 100) / 100);
    assert.equal(inv.payment.method, 'card');
    assert.equal(inv.payment.cardLast4, '4242');
    assert.equal(r.body.canReview, true);
  });

  test('only the customer, the agency, the driver and admin can see it', async () => {
    for (const t of [staff, karim, admin]) assert.equal((await call('GET', `/api/bookings/${id}/invoice`, { token: t })).status, 200);
    assert.equal((await call('GET', `/api/bookings/${id}/invoice`, { token: other.token })).status, 404);
    assert.equal((await call('GET', `/api/bookings/${id}/invoice`)).status, 401);
  });

  test('the invoice downloads as a valid PDF', async () => {
    const res = await call('GET', `/api/bookings/${id}/invoice.pdf`, { token: customer, raw: true });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    assert.match(res.headers.get('content-disposition'), /MoveMate-INV-\d+\.pdf/);
    const pdf = Buffer.from(await res.arrayBuffer()).toString('latin1');
    assert.ok(pdf.startsWith('%PDF-1.4'));
    assert.ok(pdf.trimEnd().endsWith('%%EOF'));
    // Every object offset in the cross-reference table must point at that object.
    const xrefAt = Number(/startxref\n(\d+)/.exec(pdf)[1]);
    const entries = pdf.slice(xrefAt).split('\n').slice(3).filter((l) => / 00000 n $/.test(l));
    entries.forEach((line, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, Number(line.slice(0, 10))), `object ${i + 1} offset`));
    assert.match(pdf, /\(INV-\d+\) Tj/, 'invoice number printed');
    assert.match(pdf, /Balance due/);
    assert.match(pdf, /Advance paid \\\(Card\\\)/, 'brackets are escaped inside PDF text');
  });

  test('a phone gets a 5-minute download link that cannot be used to log in', async () => {
    const link = await call('POST', `/api/bookings/${id}/invoice/link`, { token: customer });
    assert.equal(link.status, 200);
    const res = await call('GET', link.body.url, { raw: true });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    const dl = new URL(link.body.url, base).searchParams.get('dl');
    assert.equal((await call('GET', `/api/bookings/${unfinished}/invoice.pdf?dl=${encodeURIComponent(dl)}`)).status, 401, 'only for that booking');
    assert.equal((await call('GET', '/api/notifications', { token: dl })).status, 401, 'not a login token');
    assert.equal((await call('GET', `/api/bookings/${id}/invoice.pdf?dl=garbage`)).status, 401);
  });
});

describe('rate & review the agency (PB-14)', () => {
  let id;
  let unfinished;
  before(async () => {
    id = await booking(32);
    unfinished = await booking(33, { complete: false, pay: 'cash' });
  });

  test('reviews are only allowed after Completed, with 1–5 stars', async () => {
    assert.equal((await call('POST', `/api/bookings/${unfinished}/review`, { token: customer, body: { rating: 5 } })).status, 409);
    assert.equal((await call('POST', `/api/bookings/${id}/review`, { token: customer, body: { rating: 6 } })).status, 400);
    assert.equal((await call('POST', `/api/bookings/${id}/review`, { token: customer, body: { rating: 2.5 } })).status, 400);
    assert.equal((await call('POST', `/api/bookings/${id}/review`, { token: customer, body: { rating: 5, comment: 'x'.repeat(501) } })).status, 400);
    assert.equal((await call('POST', `/api/bookings/${id}/review`, { token: other.token, body: { rating: 1 } })).status, 404, 'not your booking');
    assert.equal((await call('POST', `/api/bookings/${id}/review`, { token: staff, body: { rating: 5 } })).status, 403);
  });

  test('the agency average rating updates instantly', async () => {
    const before_ = (await db.query('SELECT rating, rating_count FROM agencies WHERE id = $1', [SHIFTY])).rows[0];
    const r = await call('POST', `/api/bookings/${id}/review`, { token: customer, body: { rating: 3, comment: 'Careful packers, but 30 minutes late.' } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const expected = Math.round(((Number(before_.rating) * before_.rating_count + 3) / (before_.rating_count + 1)) * 100) / 100;
    assert.equal(r.body.agency.ratingCount, before_.rating_count + 1);
    assert.equal(r.body.agency.rating, expected);
    const pub = await call('GET', `/api/agencies/${SHIFTY}/reviews`);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.agency.ratingCount, before_.rating_count + 1);
    assert.equal(pub.body.reviews[0].comment, 'Careful packers, but 30 minutes late.');
    assert.equal(pub.body.reviews[0].author, 'Rahim U.', 'only first name + initial is public');
    const n = await call('GET', '/api/notifications', { token: staff });
    assert.ok(n.body.notifications.some((x) => x.bookingId === id && /3-star review/.test(x.title)));
  });

  test('only one review per booking', async () => {
    assert.equal((await call('POST', `/api/bookings/${id}/review`, { token: customer, body: { rating: 5 } })).status, 409);
    const b = await call('GET', `/api/bookings/${id}`, { token: customer });
    assert.equal(b.body.booking.review.rating, 3);
    assert.equal(b.body.booking.canReview, false);
  });
});

describe('admin verification, users & reports (PB-15)', () => {
  test('only the Super Admin can use the admin API', async () => {
    for (const path of ['/api/admin/overview', '/api/admin/verifications', '/api/admin/users', '/api/admin/reports', '/api/admin/reports.csv']) {
      assert.equal((await call('GET', path, { token: staff })).status, 403, path);
    }
  });

  test('S1: overview shows bookings today, active trucks, pending verifications, uptime and 7 days', async () => {
    const r = await call('GET', '/api/admin/overview', { token: admin });
    assert.equal(r.status, 200);
    const k = r.body.kpis;
    assert.ok(k.bookingsToday >= 4, 'bookings created by these tests');
    assert.ok(k.pendingVerifications >= 1, 'Fast Move Co. is pending');
    assert.equal(typeof k.activeTrucks, 'number');
    assert.ok(k.uptime.since && k.uptime.availabilityPct >= 0);
    assert.equal(r.body.last7Days.length, 7);
    assert.equal(r.body.last7Days[6].date, todayInDhaka());
  });

  test('S2: pending agencies show their documents; approving puts them in matching, rejecting needs a reason', async () => {
    const list = await call('GET', '/api/admin/verifications?type=agency', { token: admin });
    const fast = list.body.items.find((a) => a.id === FAST_MOVE);
    assert.ok(fast, 'Fast Move Co. is in the pending list');
    assert.ok(Array.isArray(fast.documents));

    const est = await call('POST', '/api/estimates', { body: { pickupArea: 'motijheel', dropoffArea: 'wari', homeType: 'studio', pickupFloor: 1, dropoffFloor: 1, heavyItems: {} } });
    created.estimates.push(est.body.estimate.id);
    const match = async () => (await call('GET', `/api/estimates/${est.body.estimate.id}/agencies?date=${addDays(35)}`)).body.agencies.map((a) => a.id);
    assert.ok(!(await match()).includes(FAST_MOVE), 'unverified agency never appears');

    assert.equal((await call('POST', `/api/admin/agencies/${FAST_MOVE}/verify`, { token: admin, body: { decision: 'reject' } })).status, 400);
    assert.equal((await call('POST', `/api/admin/agencies/${FAST_MOVE}/verify`, { token: admin, body: { decision: 'approve' } })).status, 200);
    assert.ok((await match()).includes(FAST_MOVE), 'verified agency appears straight away');

    const rej = await call('POST', `/api/admin/agencies/${FAST_MOVE}/verify`, { token: admin, body: { decision: 'reject', reason: 'Trade licence has expired' } });
    assert.equal(rej.status, 200);
    assert.ok(!(await match()).includes(FAST_MOVE), 'rejected agency disappears');
    const rejected = await call('GET', '/api/admin/verifications?type=agency&status=rejected', { token: admin });
    assert.equal(rejected.body.items.find((a) => a.id === FAST_MOVE).note, 'Trade licence has expired');
    const log = await db.query("SELECT action FROM admin_actions WHERE target_id = $1 ORDER BY created_at DESC LIMIT 2", [FAST_MOVE]);
    assert.deepEqual(log.rows.map((x) => x.action).reverse(), ['approve_agency', 'reject_agency']);
  });

  test('S2: a driver who is not verified cannot be assigned', async () => {
    await call('POST', `/api/admin/drivers/${JAMAL}/verify`, { token: admin, body: { decision: 'reject', reason: 'Licence photo unreadable' } });
    const drivers = await call('GET', '/api/admin/verifications?type=driver&status=rejected', { token: admin });
    assert.ok(drivers.body.items.some((d) => d.id === JAMAL && d.licenseNo));
    const id = await booking(34, { complete: false, pay: 'cash' });
    const alloc = await call('GET', `/api/agency/requests/${id}/allocation`, { token: staff });
    assert.equal(alloc.body.drivers.find((d) => d.id === JAMAL).verified, false);
    const r = await call('POST', `/api/agency/requests/${id}/assign`, { token: staff, body: { vehicleId: MINI_1, driverId: JAMAL } });
    assert.equal(r.status, 409);
    assert.match(r.body.message, /not verified/);
    await call('POST', `/api/admin/drivers/${JAMAL}/verify`, { token: admin, body: { decision: 'approve' } });
    assert.equal((await call('POST', `/api/agency/requests/${id}/assign`, { token: staff, body: { vehicleId: MINI_1, driverId: JAMAL } })).status, 200);
  });

  test('S3: search users; suspend (with reason) and reactivate any user', async () => {
    const victim = await registerCustomer('Suspend Me Please');
    const found = await call('GET', `/api/admin/users?q=${encodeURIComponent('suspend me')}`, { token: admin });
    assert.ok(found.body.users.some((u) => u.id === victim.id));
    const byRole = await call('GET', '/api/admin/users?role=driver', { token: admin });
    assert.ok(byRole.body.users.every((u) => u.role === 'driver') && byRole.body.users.length >= 2);

    assert.equal((await call('PATCH', `/api/admin/users/${victim.id}`, { token: admin, body: { active: false } })).status, 400, 'reason needed');
    const adminId = (await call('GET', '/api/auth/me', { token: admin })).body.user.id;
    assert.equal((await call('PATCH', `/api/admin/users/${adminId}`, { token: admin, body: { active: false, reason: 'testing myself' } })).status, 400, 'not yourself');

    assert.equal((await call('PATCH', `/api/admin/users/${victim.id}`, { token: admin, body: { active: false, reason: 'Fake bookings reported' } })).status, 200);
    assert.equal((await call('GET', '/api/notifications', { token: victim.token })).status, 403, 'existing login stops working');
    assert.equal((await call('POST', '/api/auth/login', { body: { identifier: victim.email, password: 'Secret123' } })).status, 403);
    const suspended = await call('GET', '/api/admin/users?status=suspended', { token: admin });
    assert.equal(suspended.body.users.find((u) => u.id === victim.id).suspendedReason, 'Fake bookings reported');

    assert.equal((await call('PATCH', `/api/admin/users/${victim.id}`, { token: admin, body: { active: true } })).status, 200);
    assert.equal((await call('POST', '/api/auth/login', { body: { identifier: victim.email, password: 'Secret123' } })).status, 200);
  });

  test('S4: bookings per day, completion rate and top agencies for a date range', async () => {
    const r = await call('GET', `/api/admin/reports?from=${addDays(-6)}&to=${addDays(0)}`, { token: admin });
    assert.equal(r.status, 200);
    assert.equal(r.body.bookingsPerDay.length, 7);
    const today = r.body.bookingsPerDay.at(-1);
    assert.ok(today.total >= 5 && today.completed >= 2);
    const t = r.body.totals;
    assert.equal(t.bookings, r.body.bookingsPerDay.reduce((s, d) => s + d.total, 0));
    assert.equal(t.completionRate, Math.round((t.completed / (t.completed + t.cancelled)) * 1000) / 10);
    assert.equal(r.body.topAgencies[0].id, SHIFTY);
    assert.equal((await call('GET', '/api/admin/reports?from=2026-13-01', { token: admin })).status, 400);
    assert.equal((await call('GET', `/api/admin/reports?from=${addDays(1)}&to=${addDays(0)}`, { token: admin })).status, 400);
  });

  test('S4: the report exports as CSV', async () => {
    const res = await call('GET', `/api/admin/reports.csv?from=${addDays(-1)}&to=${addDays(0)}`, { token: admin, raw: true });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    assert.match(res.headers.get('content-disposition'), /attachment; filename="movemate-bookings-/);
    const text = await res.text();
    const lines = text.replace(/^﻿/, '').trim().split('\r\n');
    assert.equal(lines[0], 'Booking,Created (Dhaka),Move date,Status,Customer,Agency,Total (BDT),Paid online (BDT),Rating');
    assert.ok(lines.length >= 6);
    assert.ok(lines.some((l) => l.includes('Shifty Movers Ltd.') && l.includes(',completed,')));
    assert.equal(adminRoutes.csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"', 'formulas are neutralised');
    assert.equal(adminRoutes.csvCell('Dhaka, BD'), '"Dhaka, BD"');
  });
});

describe('security hardening (EN-03)', () => {
  test('responses carry safe browser headers', async () => {
    const r = await call('GET', '/api/health');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-powered-by'), null);
  });

  test('unknown API routes return JSON 404', async () => {
    const r = await call('GET', '/api/does-not-exist');
    assert.equal(r.status, 404);
    assert.equal(r.body.error, 'Not Found');
  });
});
