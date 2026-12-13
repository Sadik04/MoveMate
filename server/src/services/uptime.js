// Uptime for the admin overview (S1). Checks the database once a minute and keeps
// the results since the server started, so the admin sees real availability, not a guess.
const db = require('../db');

const startedAt = new Date();
let checks = 0;
let ok = 0;
let lastError = null;

async function check() {
  checks += 1;
  try {
    await db.query('SELECT 1');
    ok += 1;
    lastError = null;
  } catch (err) {
    lastError = { at: new Date().toISOString(), message: err.message };
  }
}

let timer = null;
function start() {
  if (timer) return;
  check(); // first check straight away
  timer = setInterval(check, 60000);
  timer.unref();
}

function status() {
  return {
    since: startedAt.toISOString(),
    seconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
    checks,
    availabilityPct: checks ? Math.round((ok / checks) * 10000) / 100 : 100,
    lastError,
  };
}

module.exports = { start, status, check };
