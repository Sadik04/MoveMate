const app = require('./app');
const config = require('./config');
const db = require('./db');
const emailVerification = require('./services/emailVerification');

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`MoveMate API running on http://localhost:${config.port}`);
  console.log(`Health check:      http://localhost:${config.port}/api/health`);
  const how = {
    email: 'ON - codes are emailed through Brevo',
    console: 'ON - no BREVO_API_KEY, so codes are printed here in this window',
    off: 'OFF - set BREVO_API_KEY and EMAIL_FROM to turn it on',
  };
  console.log(`Email verification: ${how[emailVerification.mode()]}`);
  console.log(`Chat assistant:     ${process.env.GEMINI_API_KEY ? 'AI answers (Gemini) + quick answers' : 'quick answers only (set GEMINI_API_KEY for AI answers)'}`);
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
