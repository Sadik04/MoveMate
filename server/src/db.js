const { Pool } = require('pg');
const config = require('./config');

const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.databaseSsl ? { rejectUnauthorized: false } : false,
  max: 10,
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL error:', err.message);
});

/** Run one query: db.query('SELECT ... WHERE id = $1', [id]) */
function query(text, params) {
  return pool.query(text, params);
}

/**
 * Run several queries in one transaction. The callback gets a client.
 * client.afterCommit(fn) runs fn only once the transaction is saved
 * (used to send live updates and push notifications for committed data).
 */
async function withTransaction(callback) {
  const client = await pool.connect();
  const hooks = [];
  client.afterCommit = (fn) => hooks.push(fn);
  let result;
  try {
    await client.query('BEGIN');
    result = await callback(client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    delete client.afterCommit;
    client.release();
  }
  for (const fn of hooks) {
    try {
      fn();
    } catch (err) {
      console.error('afterCommit hook failed:', err.message);
    }
  }
  return result;
}

module.exports = { pool, query, withTransaction };
