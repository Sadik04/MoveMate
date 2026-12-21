// Release 1.2: MoveMate Assistant (chat). Run after "npm run db:setup":   npm test
process.env.CHAT_RATE_LIMIT = '1000';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const db = require('../src/db');
const chatbot = require('../src/services/chatbot');

// Tests never call the real Gemini, even if server/.env has a key.
delete process.env.GEMINI_API_KEY;

let server;
let base;

async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}
const chat = (body) => call('POST', '/api/chat', body);

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await db.pool.end();
});

describe('quick answers (free, no AI key)', () => {
  test('the chat offers quick questions and says it is in quick-answer mode', async () => {
    const r = await call('GET', '/api/chat/questions');
    assert.equal(r.status, 200);
    assert.equal(r.body.mode, 'faq');
    assert.ok(r.body.questions.length >= 5);
    assert.ok(r.body.questions.some((q) => q.id === 'price'));
    assert.equal((await call('GET', '/api/health')).body.chatbot, 'faq');
  });

  test('a quick question gets its answer, a button and follow-up questions', async () => {
    const r = await chat({ questionId: 'price' });
    assert.equal(r.status, 200);
    assert.equal(r.body.source, 'faq');
    assert.match(r.body.answer, /৳600/);
    assert.match(r.body.answer, /Pickup/);
    assert.equal(r.body.action, 'estimate');
    assert.equal(r.body.suggestions.length, 3);
    assert.ok(r.body.suggestions.every((s) => s.id !== 'price'));
  });

  test('the agency answer lists the verified agencies from the database', async () => {
    const r = await chat({ questionId: 'agencies' });
    const { rows } = await db.query("SELECT name FROM agencies WHERE verification_status = 'verified'");
    assert.ok(rows.length > 0);
    for (const { name } of rows.slice(0, 5)) assert.ok(r.body.answer.includes(name), name);
    const { rows: pending } = await db.query("SELECT name FROM agencies WHERE verification_status <> 'verified'");
    for (const { name } of pending) assert.ok(!r.body.answer.includes(name), `${name} is not verified`);
  });

  test('typed questions, in English or Banglish, find the right answer', async () => {
    const cases = {
      'How much does it cost to move a 2 BHK?': 'price',
      'koto taka lagbe?': 'price',
      'Do you cover Uttara?': 'areas',
      'Can I pay with bKash?': 'payment',
      'Where is my truck?': 'track',
      'Can I cancel my booking?': 'cancel',
      'Which truck do I need for a 2 bhk?': 'vehicles',
      'I want to move my piano': 'items',
      'I own a moving company, can I join?': 'partner',
      'Which agencies can I book in Gulshan?': 'agencies',
      'How many packers do I need?': 'vehicles',
    };
    for (const [message, id] of Object.entries(cases)) {
      assert.equal(chatbot.match(message)?.id, id, message);
    }
    const r = await chat({ message: 'Can I pay with bKash?' });
    assert.equal(r.body.source, 'faq');
    assert.match(r.body.answer, /bKash, Nagad or card/);
  });

  test('an unrelated question gets a polite answer and suggestions', async () => {
    const r = await chat({ message: 'Tell me a joke about cats' });
    assert.equal(r.status, 200);
    assert.equal(r.body.source, 'fallback');
    assert.ok(r.body.suggestions.length >= 3);
  });

  test('empty or very long messages are refused', async () => {
    assert.equal((await chat({ message: '   ' })).status, 400);
    assert.equal((await chat({})).status, 400);
    assert.equal((await chat({ message: 'x'.repeat(501) })).status, 400);
  });

  test('the cancel answer does not promise a feature that does not exist', async () => {
    const r = await chat({ questionId: 'cancel' });
    assert.match(r.body.answer, /can't cancel/);
  });
});

describe('AI answers with Gemini (free tier)', () => {
  const realFetch = globalThis.fetch;
  let requests = [];
  let geminiStatus = 200;

  before(() => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('https://generativelanguage.googleapis.com/')) {
        requests.push({ url: String(url), headers: options.headers, body: JSON.parse(options.body) });
        if (geminiStatus !== 200) return new Response('{"error":{"message":"quota"}}', { status: geminiStatus });
        return new Response(JSON.stringify({
          candidates: [{ content: { parts: [{ text: '**Yes!** MoveMate covers Uttara.\n* Get an instant estimate to see agencies.' }] } }],
        }), { status: 200 });
      }
      return realFetch(url, options);
    };
  });
  after(() => {
    globalThis.fetch = realFetch;
    delete process.env.GEMINI_API_KEY;
  });

  test('typed questions go to Gemini with the MoveMate facts; markdown is removed', async () => {
    requests = [];
    const history = [{ from: 'user', text: 'Hi' }, { from: 'bot', text: 'Hello! How can I help?' }];
    const r = await chat({ message: 'Do you work in Uttara?', history });
    assert.equal(r.status, 200);
    assert.equal(r.body.source, 'ai');
    assert.equal(r.body.answer, 'Yes! MoveMate covers Uttara.\n• Get an instant estimate to see agencies.');
    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /models\/gemini-flash-lite-latest:generateContent$/);
    assert.equal(requests[0].headers['x-goog-api-key'], 'test-gemini-key');
    const system = requests[0].body.system_instruction.parts[0].text;
    assert.match(system, /ONLY the facts/);
    assert.match(system, /Uttara/);
    assert.match(system, /Gulshan Premium Movers/, 'live agency list is included');
    const turns = requests[0].body.contents;
    assert.deepEqual(turns.map((t) => t.role), ['user', 'model', 'user']);
    assert.equal(turns[2].parts[0].text, 'Do you work in Uttara?');
    assert.equal((await call('GET', '/api/chat/questions')).body.mode, 'ai');
  });

  test('quick questions never use the AI (no quota used)', async () => {
    requests = [];
    const r = await chat({ questionId: 'payment' });
    assert.equal(r.body.source, 'faq');
    assert.equal(requests.length, 0);
  });

  test('if Gemini fails (for example the free quota is used up), the built-in answers take over', async () => {
    geminiStatus = 429;
    try {
      const r = await chat({ message: 'How much does it cost?' });
      assert.equal(r.status, 200);
      assert.equal(r.body.source, 'faq');
      assert.match(r.body.answer, /৳120 per cubic metre/);
    } finally {
      geminiStatus = 200;
    }
  });

  test('GEMINI_MODEL changes the model', async () => {
    requests = [];
    process.env.GEMINI_MODEL = 'gemini-other-model';
    try {
      await chat({ message: 'hello' });
      assert.match(requests[0].url, /models\/gemini-other-model:generateContent$/);
    } finally {
      delete process.env.GEMINI_MODEL;
    }
  });
});
