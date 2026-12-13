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

const app = express();

app.disable('x-powered-by');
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
    res.json({ status: 'ok', database: 'connected' });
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
