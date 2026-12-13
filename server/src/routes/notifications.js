// Notifications for every role (PB-12): in-app list with read / unread state,
// a live event stream (delivered in well under 5 s) and Firebase push tokens.
const express = require('express');
const db = require('../db');
const { authenticate } = require('../middleware/auth');
const events = require('../services/events');
const push = require('../services/push');
const { UUID_RE } = require('../utils/estimateValidation');

const router = express.Router();

const toNotification = (n) => ({
  id: n.id, title: n.title, message: n.message, isRead: n.is_read, bookingId: n.booking_id, createdAt: n.created_at,
});

/** GET /api/notifications  (C11) - latest 30 + unread count */
router.get('/notifications', authenticate, async (req, res) => {
  const [list, unread] = await Promise.all([
    db.query(
      `SELECT id, title, message, is_read, booking_id, created_at
         FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [req.user.id],
    ),
    db.query('SELECT count(*) AS n FROM notifications WHERE user_id = $1 AND is_read = false', [req.user.id]),
  ]);
  res.json({ unread: Number(unread.rows[0].n), notifications: list.rows.map(toNotification) });
});

/** POST /api/notifications/read-all */
router.post('/notifications/read-all', authenticate, async (req, res) => {
  await db.query('UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false', [req.user.id]);
  events.publish([req.user.id], 'read', { all: true });
  res.json({ ok: true });
});

/** POST /api/notifications/:id/read */
router.post('/notifications/:id/read', authenticate, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'Notification not found.' });
  const { rows } = await db.query(
    'UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2 RETURNING id',
    [req.params.id, req.user.id],
  );
  if (!rows[0]) return res.status(404).json({ error: 'Not Found', message: 'Notification not found.' });
  events.publish([req.user.id], 'read', { id: req.params.id });
  return res.json({ ok: true });
});

/** GET /api/events - live updates (Server-Sent Events). Keep the connection open. */
router.get('/events', authenticate, (req, res) => events.open(req, res));

/** GET /api/push/config - is Firebase push switched on, and the public web settings */
router.get('/push/config', authenticate, (req, res) => res.json(push.webConfig()));

/** POST /api/push/tokens  Body: { token, platform } - register this browser / phone for FCM */
router.post('/push/tokens', authenticate, async (req, res) => {
  const token = String(req.body?.token || '');
  const platform = ['web', 'android', 'ios'].includes(req.body?.platform) ? req.body.platform : 'web';
  if (token.length < 20 || token.length > 512) {
    return res.status(400).json({ error: 'Validation failed', message: 'Invalid device token.', fields: { token: 'Invalid' } });
  }
  await db.query(
    `INSERT INTO push_tokens (token, user_id, platform) VALUES ($1, $2, $3)
     ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, last_seen_at = now()`,
    [token, req.user.id, platform],
  );
  return res.status(201).json({ ok: true, pushEnabled: push.enabled() });
});

/** DELETE /api/push/tokens  Body: { token } - e.g. on log out */
router.delete('/push/tokens', authenticate, async (req, res) => {
  await db.query('DELETE FROM push_tokens WHERE token = $1 AND user_id = $2', [String(req.body?.token || ''), req.user.id]);
  res.json({ ok: true });
});

module.exports = router;
