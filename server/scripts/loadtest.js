#!/usr/bin/env node
// NFR-01 load test (EN-03): "respond to user requests within 2 seconds under normal load".
// Starts the API in this process, then N virtual users repeat the busiest real requests
// for D seconds and we measure every response time. No extra package needed.
//
//   npm run loadtest                      # 50 users, 30 seconds
//   npm run loadtest -- --users 200 --seconds 60
//
// Passes when the 95th-percentile response time is under 2000 ms and there are no server errors.
process.env.AUTH_RATE_LIMIT = '100000';
process.env.ESTIMATE_RATE_LIMIT = '100000';
process.env.API_RATE_LIMIT = '10000000';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? Number(args[i + 1]) : def; };
const USERS = opt('users', 50);
const SECONDS = opt('seconds', 30);
const LIMIT_MS = 2000;

const app = require('../src/app');
const db = require('../src/db');

const AREAS = ['dhanmondi', 'gulshan', 'mirpur', 'uttara', 'banani', 'mohammadpur', 'bashundhara', 'motijheel'];
const HOMES = ['studio', 'one_bhk', 'two_bhk'];
const results = new Map(); // name -> [ms]
let errors = 0;
let serverErrors = 0;

function pct(list, p) {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

async function main() {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const timed = async (name, method, path, { body, token } = {}) => {
    const start = performance.now();
    try {
      const res = await fetch(base + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => null);
      if (res.status >= 500) serverErrors += 1;
      else if (res.status >= 400) errors += 1;
      return json;
    } catch {
      serverErrors += 1;
      return null;
    } finally {
      if (!results.has(name)) results.set(name, []);
      results.get(name).push(performance.now() - start);
    }
  };

  const login = await (await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'customer@movemate.com', password: 'Customer@1234' }),
  })).json();
  if (!login.token) throw new Error('Run "npm run db:setup" first (demo customer missing).');
  const token = login.token;
  const date = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const estimateIds = [];

  console.log(`Load test: ${USERS} virtual users for ${SECONDS} s against ${base} …`);
  const end = Date.now() + SECONDS * 1000;
  async function user(n) {
    let i = 0;
    while (Date.now() < end) {
      i += 1;
      const pick = (list) => list[(n + i) % list.length];
      const r = await timed('POST /api/estimates (instant estimate)', 'POST', '/api/estimates', {
        body: { pickupArea: pick(AREAS), dropoffArea: pick([...AREAS].reverse()), homeType: pick(HOMES), pickupFloor: 1 + (i % 4), dropoffFloor: 1, heavyItems: { fridge: i % 2 } },
      });
      if (r?.estimate) {
        estimateIds.push(r.estimate.id);
        await timed('GET /api/estimates/:id/agencies (matching)', 'GET', `/api/estimates/${r.estimate.id}/agencies?date=${date}`);
      }
      await timed('GET /api/bookings (my bookings)', 'GET', '/api/bookings', { token });
      await timed('GET /api/notifications', 'GET', '/api/notifications', { token });
      await timed('GET /api/health', 'GET', '/api/health');
    }
  }
  const started = Date.now();
  await Promise.all(Array.from({ length: USERS }, (_, n) => user(n)));
  const seconds = (Date.now() - started) / 1000;

  const all = [].concat(...results.values());
  const rows = [...results.entries()].map(([name, list]) => ({
    request: name, count: list.length, p50: Math.round(pct(list, 50)), p95: Math.round(pct(list, 95)), p99: Math.round(pct(list, 99)), max: Math.round(Math.max(...list)),
  }));
  console.table(rows);
  const p95 = Math.round(pct(all, 95));
  console.log(`Total: ${all.length} requests in ${seconds.toFixed(1)} s = ${Math.round(all.length / seconds)} requests/s`);
  console.log(`All requests: p50 ${Math.round(pct(all, 50))} ms · p95 ${p95} ms · p99 ${Math.round(pct(all, 99))} ms · max ${Math.round(Math.max(...all))} ms`);
  console.log(`Client errors (4xx): ${errors} · server errors (5xx / network): ${serverErrors}`);
  const pass = p95 < LIMIT_MS && serverErrors === 0;
  console.log(pass ? `PASS: NFR-01 met (95% of requests under ${LIMIT_MS} ms with ${USERS} users).` : `FAIL: NFR-01 not met (p95 ${p95} ms, ${serverErrors} server errors).`);

  // Remove the estimates the test created.
  for (let k = 0; k < estimateIds.length; k += 500) await db.query('DELETE FROM estimates WHERE id = ANY($1::uuid[])', [estimateIds.slice(k, k + 500)]);
  server.closeAllConnections?.();
  server.close();
  await db.pool.end();
  process.exit(pass ? 0 : 1);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
