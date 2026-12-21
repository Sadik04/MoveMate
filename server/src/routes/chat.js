// MoveMate Assistant (release 1.2): public chat for common questions. See services/chatbot.js.
const express = require('express');
const { rateLimit } = require('../middleware/rateLimit');
const chatbot = require('../services/chatbot');

const router = express.Router();

// Protects the free Gemini quota: 20 messages a minute per visitor (CHAT_RATE_LIMIT to change).
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.CHAT_RATE_LIMIT) || 20,
  keyFn: (req) => `chat:${req.ip}`,
});

/** GET /api/chat/questions  - the quick-question buttons */
router.get('/chat/questions', (req, res) => {
  res.json({ mode: chatbot.mode(), questions: chatbot.quickQuestions() });
});

/**
 * POST /api/chat
 * Body: { questionId } for a quick question, or { message, history? } for a typed one.
 * history: the last few messages [{ from: 'user'|'bot', text }] so follow-up questions make sense.
 */
router.post('/chat', chatLimiter, async (req, res) => {
  const body = req.body || {};
  const questionId = typeof body.questionId === 'string' ? body.questionId.slice(0, 40) : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!questionId && !message) {
    return res.status(400).json({ error: 'Validation failed', message: 'Type a question first.' });
  }
  if (message.length > 500) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please keep your question under 500 characters.' });
  }
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((m) => m && (m.from === 'user' || m.from === 'bot') && typeof m.text === 'string' && m.text.trim())
    .slice(-8)
    .map((m) => ({ from: m.from, text: m.text.slice(0, 1000) }));
  return res.json(await chatbot.reply({ questionId, message, history }));
});

module.exports = router;
