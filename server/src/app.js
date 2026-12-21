const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const config = require('./config');
const db = require('./db');
const authRoutes = require('./routes/auth');
const roleRoutes = require('./routes/roles');
const estimateRoutes = require('./routes/estimates');
const bookingRoutes = require('./routes/bookings');
const agencyRequestRoutes = require('./routes/agencyRequests');
const notificationRoutes = require('./routes/notifications');
const agencyFleetRoutes = require('./routes/agencyFleet');
const allocationRoutes = require('./routes/allocation');
const driverRoutes = require('./routes/driver');
const mapsRoutes = require('./routes/maps');
const invoiceRoutes = require('./routes/invoices');
const adminRoutes = require('./routes/admin');
const chatRoutes = require('./routes/chat');
const { rateLimit } = require('./middleware/rateLimit');
const uptime = require('./services/uptime');
const emailVerification = require('./services/emailVerification');
const chatbot = require('./services/chatbot');

const app = express();

app.disable('x-powered-by');
// Behind a hosting proxy (Render etc.) the real client IP is in X-Forwarded-For.
if (config.isProduction) app.set('trust proxy', 1);

// Sprint 6 hardening: safe browser defaults on every response (what the "helmet" package would add).
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
    'Cross-Origin-Opener-Policy': 'same-origin',
  });
  if (config.isProduction) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains'); // HTTPS only (NFR-03)
  next();
});
// A generous limit per IP for the whole API, so one client cannot flood the server.
app.use('/api', rateLimit({ windowMs: 60 * 1000, max: Number(process.env.API_RATE_LIMIT) || 600, keyFn: (req) => `api:${req.ip}` }));
app.use(cors({
  origin(origin, callback) {
    // Mobile apps and tools like Postman send no Origin header.
    if (!origin || config.corsOrigins.includes(origin) || !config.isProduction) return callback(null, true);
    return callback(null, false);
  },
}));
// Documents (trade licence) may be up to 5 MB, sent as base64; every other request is small.
const smallJson = express.json({ limit: '100kb' });
const uploadJson = express.json({ limit: '8mb' });
app.use((req, res, next) => (req.path === '/api/agency/documents' ? uploadJson : smallJson)(req, res, next));

app.get('/api/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    // emailVerification: 'email' (codes are emailed), 'console' (laptop: printed in the server window) or 'off'.
    // chatbot: 'ai' (Gemini answers typed questions) or 'faq' (built-in answers only).
    res.json({ status: 'ok', database: 'connected', emailVerification: emailVerification.mode(), chatbot: chatbot.mode() });
  } catch (err) {
    res.status(503).json({ status: 'error', database: 'unreachable', message: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api', roleRoutes);
app.use('/api', estimateRoutes);
app.use('/api', bookingRoutes);
app.use('/api', agencyRequestRoutes);
app.use('/api', notificationRoutes);
app.use('/api', agencyFleetRoutes);
app.use('/api', allocationRoutes);
app.use('/api', driverRoutes);
app.use('/api', mapsRoutes);
app.use('/api', invoiceRoutes);
app.use('/api', adminRoutes);
app.use('/api', chatRoutes);

// Sprint 6 deployment: serve the built web app (web/dist) from the same server, so one
// service runs the whole site. Any non-API path returns index.html (single-page app).
const webDist = path.resolve(__dirname, '../../web/dist');
if (fs.existsSync(path.join(webDist, 'index.html'))) {
  app.use(express.static(webDist, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(webDist, 'index.html')));
}
uptime.start();

// 404 for unknown routes
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found', message: `No route for ${req.method} ${req.path}` });
});

// Central error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Too Large', message: 'The request is too large.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Bad Request', message: 'Request body must be valid JSON.' });
  }
  console.error(err);
  return res.status(500).json({ error: 'Server Error', message: 'Something went wrong. Please try again.' });
});

module.exports = app;
