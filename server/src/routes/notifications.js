// In-app notifications for every role (push notifications come in Sprint 5).
const express = require('express');
const db = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

/** GET /api/notifications */
router.get('/notifications', authenticate, async (req, res) => {
  const { rows } = await db.query(
    `SELECT id, title, message, is_read, booking_id, created_at
       FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
    [req.user.id],
  );
  res.json({
    unread: rows.filter((n) => !n.is_read).length,
    notifications: rows.map((n) => ({
      id: n.id, title: n.title, message: n.message, isRead: n.is_read, bookingId: n.booking_id, createdAt: n.created_at,
    })),
  });
});

/** POST /api/notifications/read-all */
router.post('/notifications/read-all', authenticate, async (req, res) => {
  await db.query('UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false', [req.user.id]);
  res.json({ ok: true });
});

module.exports = router;
