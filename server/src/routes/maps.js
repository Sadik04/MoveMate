// Google Maps settings for the web app (Sprint 5, live GPS on Google Maps).
// The browser key is public by nature, so it must be a separate key restricted to
// your web address (HTTP referrer) and the "Maps JavaScript API" — never the server key.
const express = require('express');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

/** GET /api/maps/config → { provider: 'google' | 'osm', browserKey, mapId, trafficEta } */
router.get('/maps/config', authenticate, (req, res) => {
  const browserKey = process.env.GOOGLE_MAPS_BROWSER_KEY || null;
  res.json({
    provider: browserKey ? 'google' : 'osm',
    browserKey,
    mapId: process.env.GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID',
    trafficEta: Boolean(process.env.GOOGLE_MAPS_API_KEY), // server can ask Google for live-traffic ETAs
  });
});

module.exports = router;
