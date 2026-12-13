const app = require('./app');
const config = require('./config');
const db = require('./db');

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`MoveMate API running on http://localhost:${config.port}`);
  console.log(`Health check:      http://localhost:${config.port}/api/health`);
});

// Graceful shutdown (hosting platforms send SIGTERM on every deploy): finish open requests, then close the database pool.
function shutdown(signal) {
  console.log(`${signal} received, shutting down…`);
  server.close(() => db.pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 10000).unref();
  server.closeIdleConnections?.();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
