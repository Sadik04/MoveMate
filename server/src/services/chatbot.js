// MoveMate Assistant (release 1.2): answers common questions on the website.
//
// Free in both modes:
//   'faq' - always available: quick questions and keyword matching on the answers below.
//   'ai'  - when GEMINI_API_KEY is set: typed questions are answered by Google Gemini (free tier),
//           using only the facts below. If Gemini fails or its free quota runs out, the
//           assistant falls back to the FAQ answers, so the chat never breaks.
// Settings: GEMINI_API_KEY (Google AI Studio → Get API key), optional GEMINI_MODEL.

const db = require('../db');
const { AREAS, HOME_TYPES, HEAVY_ITEMS, VEHICLES, areaById } = require('../data/catalog');
const { ADVANCE_RATE } = require('./bookings');

const DEFAULT_MODEL = 'gemini-flash-lite-latest';
const taka = (n) => `৳${Number(n).toLocaleString('en-US')}`;
const advancePct = `${Math.round(ADVANCE_RATE * 100)}%`;

/** Live list of agencies customers can book (verified), best rated first. */
async function verifiedAgencies() {
  const { rows } = await db.query(
    `SELECT name, base_area, rating, rating_count
       FROM agencies WHERE verification_status = 'verified'
      ORDER BY rating DESC, rating_count DESC, name LIMIT 12`,
  );
  return rows;
}

// action: a button the website shows under the answer ('estimate', 'register', 'track', 'bookings').
const FAQ = [
  {
    id: 'what',
    question: 'What is MoveMate?',
    keywords: ['what', 'movemate', 'service', 'platform', 'website', 'app', 'ki', 'kaj'],
    answer: () => 'MoveMate is a relocation platform for Dhaka. It connects you with verified moving agencies (packers & movers). '
      + 'You get an instant price estimate, book and pay a small advance online, watch the truck live on a map on moving day, '
      + 'and get a digital invoice afterwards.',
    action: 'estimate',
  },
  {
    id: 'how',
    question: 'How does it work?',
    keywords: ['how', 'work', 'works', 'steps', 'process', 'book', 'start', 'kivabe', 'kibhabe'],
    answer: () => '1. Get an instant estimate: choose your home size, heavy items, pickup and drop-off.\n'
      + '2. Pick an agency from the suggested list ("Best Match" first).\n'
      + `3. Book and pay a ${advancePct} advance online. The rest is paid on moving day.\n`
      + '4. The agency accepts and assigns a truck and driver.\n'
      + '5. On moving day you track the truck live and get updates.\n'
      + '6. After the move you get an invoice (PDF) and can rate the agency.',
    action: 'estimate',
  },
  {
    id: 'price',
    question: 'How is the price calculated?',
    keywords: ['price', 'cost', 'costs', 'charge', 'charges', 'fee', 'fees', 'much', 'expensive', 'cheap', 'rate', 'rates',
      'quote', 'estimate', 'budget', 'taka', 'tk', 'bdt', 'dam', 'koto', 'khoroch', 'bhara', 'vara'],
    answer: () => 'The price is worked out from:\n'
      + `• Vehicle base fare + per km:\n${VEHICLES.map((v) => `   – ${v.label}: ${taka(v.baseFare)} + ${taka(v.perKm)}/km`).join('\n')}\n`
      + '• Load: ৳120 per cubic metre\n'
      + '• Packers: ৳600 each\n'
      + '• Heavy items (fridge, sofa, AC, piano…): a handling fee each\n'
      + '• Floors: ৳300 per floor by stairs, ৳50 per floor with a lift\n'
      + 'You see a price range in under 5 seconds, without an account. Tap "Get an instant estimate".',
    action: 'estimate',
  },
  {
    id: 'estimate',
    question: 'Can I get a price without an account?',
    keywords: ['without', 'account', 'guest', 'free', 'instant', 'quick', 'signup', 'register'],
    answer: () => 'Yes. The instant estimate is free and needs no account: choose your home size, heavy items, pickup and drop-off, '
      + 'and you get a price range plus the right vehicle and crew size in a few seconds. You only create an account when you book.',
    action: 'estimate',
  },
  {
    id: 'areas',
    question: 'Which areas do you cover?',
    keywords: ['area', 'areas', 'cover', 'coverage', 'locations', 'city', 'dhaka', 'outside', 'zone', 'zones',
      'district', 'savar', 'gazipur', 'uttara', 'mirpur', 'gulshan', 'dhanmondi', 'kothay'],
    answer: () => `MoveMate works across Dhaka: ${AREAS.map((a) => a.name).join(', ')}. `
      + 'You are matched with verified agencies based within 25 km of your pickup point.',
    action: 'estimate',
  },
  {
    id: 'agencies',
    question: 'Which moving agencies can I book?',
    keywords: ['which', 'agency', 'agencies', 'company', 'companies', 'mover', 'movers', 'who', 'best', 'top', 'rated', 'list', 'option', 'options'],
    answer: async () => {
      let list;
      try {
        list = await verifiedAgencies();
      } catch (err) {
        console.error(`Chat: could not load agencies: ${err.message}`);
        return 'I couldn\'t load the agency list right now. Get an instant estimate to see the agencies near you.';
      }
      if (!list.length) return 'No agencies are verified yet. Please check again soon.';
      const lines = list.map((a) => `• ${a.name}${a.base_area ? ` (${areaById.get(a.base_area)?.name || a.base_area})` : ''}`
        + `${Number(a.rating_count) > 0 ? ` – ${Number(a.rating).toFixed(1)}★ from ${a.rating_count} review${Number(a.rating_count) === 1 ? '' : 's'}` : ''}`);
      return `These verified agencies take bookings right now:\n${lines.join('\n')}\n`
        + 'After an estimate, MoveMate suggests the ones near you with a free vehicle, "Best Match" first.';
    },
    action: 'estimate',
  },
  {
    id: 'payment',
    question: 'How do I pay?',
    keywords: ['pay', 'paying', 'payment', 'payments', 'bkash', 'nagad', 'card', 'cash', 'advance', 'deposit', 'cod', 'refund', 'money', 'taka'],
    answer: () => `You pay a ${advancePct} advance online to confirm the booking, by bKash, Nagad or card, or choose cash on delivery. `
      + 'The rest is paid on moving day. Payments in this project run in test (sandbox) mode, so no real money is taken. '
      + 'MoveMate never stores PINs or full card numbers.',
  },
  {
    id: 'track',
    question: 'Can I track my move live?',
    keywords: ['track', 'tracking', 'live', 'gps', 'map', 'where', 'driver', 'eta', 'arrive', 'location', 'status', 'kothay'],
    answer: () => 'Yes. When the driver starts the trip, you see the truck on a live map with an ETA, plus updates for each step '
      + '(on the way, arrived, loading, in transit, delivered). Open "Track my move" after logging in, on the website or the app.',
    action: 'track',
  },
  {
    id: 'vehicles',
    question: 'Which truck and how many packers do I need?',
    keywords: ['need', 'truck', 'trucks', 'vehicle', 'vehicles', 'pickup', 'van', 'size', 'packer', 'packers', 'crew', 'labour', 'labor', 'worker', 'workers', 'people', 'gari'],
    answer: () => 'MoveMate picks the smallest vehicle that fits your load:\n'
      + `${VEHICLES.map((v) => `• ${v.label}: up to ${v.capacityM3} m³`).join('\n')}\n`
      + `Packers: ${HOME_TYPES.map((h) => `${h.label} ${h.baseCrew}`).join(', ')}; `
      + '+1 for every 3 heavy items and +1 for 3rd floor or higher without a lift (max 6).',
    action: 'estimate',
  },
  {
    id: 'items',
    question: 'Do you move heavy items like a fridge or piano?',
    keywords: ['fridge', 'refrigerator', 'sofa', 'wardrobe', 'almirah', 'bed', 'washing', 'machine', 'dining', 'table', 'ac', 'piano', 'heavy', 'furniture', 'items'],
    answer: () => `Yes. Tick them in the estimate and they are added to the load and price: ${HEAVY_ITEMS.map((i) => `${i.label} ${taka(i.handlingFee)}`).join(', ')} handling each.`,
    action: 'estimate',
  },
  {
    id: 'safe',
    question: 'Are the agencies and drivers verified?',
    keywords: ['safe', 'safety', 'trust', 'trusted', 'verified', 'verify', 'licence', 'license', 'legit', 'secure', 'reliable', 'review', 'reviews', 'rating'],
    answer: () => 'Yes. Every agency uploads its trade licence and is checked by the MoveMate admin before customers can see it, '
      + 'and drivers are verified too. After each move, customers rate the agency (1–5 stars), and those reviews are shown on its profile.',
  },
  {
    id: 'invoice',
    question: 'Will I get an invoice?',
    keywords: ['invoice', 'receipt', 'bill', 'pdf', 'memo', 'download'],
    answer: () => 'Yes. When the move is completed you get a digital invoice in "My bookings", with the price breakdown, the advance paid '
      + 'and the balance. You can download it as a PDF.',
    action: 'bookings',
  },
  {
    id: 'account',
    question: 'How do I create an account?',
    keywords: ['account', 'sign', 'signup', 'register', 'join', 'create', 'email', 'code', 'otp', 'verification', 'login', 'log'],
    answer: () => 'Tap "Create an account", fill in your name, email and a password, and enter the 6-digit code we email you. '
      + 'The code works for 10 minutes; check Spam if you can\'t find it.',
    action: 'register',
  },
  {
    id: 'password',
    question: 'I forgot my password. What do I do?',
    keywords: ['forgot', 'forget', 'password', 'reset', 'recover', 'locked', 'pass'],
    answer: () => 'On the login page tap "Forgot password?", enter your email and we send you a 6-digit code. '
      + 'Type the code and your new password, and you are logged in. The code works for 10 minutes; check Spam if you can\'t find it.',
  },
  {
    id: 'profile',
    question: 'How do I change my name or phone number?',
    keywords: ['profile', 'name', 'phone', 'number', 'mobile', 'change', 'update', 'details', 'edit'],
    answer: () => 'Log in and open "My profile". You can change your name and phone number there. '
      + 'Your email is your login, so it can\'t be changed.',
  },
  {
    id: 'cancel',
    question: 'Can I cancel or change a booking?',
    keywords: ['cancel', 'cancellation', 'change', 'reschedule', 'date', 'modify', 'edit', 'postpone'],
    answer: () => 'You can\'t cancel or change a booking in the app yet. Please contact the agency you booked with. '
      + 'An agency can also decline a request, and then you can book another one.',
    action: 'bookings',
  },
  {
    id: 'partner',
    question: 'I run a moving company. Can I join?',
    keywords: ['join', 'partner', 'agency', 'business', 'company', 'own', 'list', 'listed', 'driver', 'work', 'job', 'jobs', 'become'],
    answer: () => 'Yes. Sign up as "Agency", then follow the checklist: set your base area, add vehicles and drivers, and upload your trade licence. '
      + 'Once the MoveMate admin approves you, customers start seeing your agency. Drivers sign up as "Driver / packer".',
    action: 'register',
  },
];

const byId = new Map(FAQ.map((f) => [f.id, f]));
const QUICK = ['what', 'how', 'price', 'areas', 'agencies', 'payment', 'track'];

const words = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9\u0980-\u09ff\s]/g, ' ').split(/\s+/).filter(Boolean);

/** Best FAQ entry for a typed question, or null. */
function match(text) {
  const w = new Set(words(text));
  let best = null;
  let bestScore = 0;
  for (const f of FAQ) {
    let score = 0;
    for (const k of f.keywords) if (w.has(k)) score += k.length >= 6 ? 3 : k.length >= 4 ? 2 : 1;
    if (words(f.question).every((q) => w.has(q))) score += 3;
    if (score > bestScore) { best = f; bestScore = score; }
  }
  return bestScore >= 2 ? best : null;
}

const suggestionsAfter = (id) => FAQ.filter((f) => f.id !== id && (QUICK.includes(f.id) || f.id === 'safe'))
  .slice(0, 3).map(({ id: qid, question }) => ({ id: qid, question }));

function mode() {
  return process.env.GEMINI_API_KEY ? 'ai' : 'faq';
}

/** All facts as plain text, for the AI's instructions. */
async function knowledge() {
  const parts = [];
  for (const f of FAQ) parts.push(`Q: ${f.question}\nA: ${await f.answer()}`);
  return parts.join('\n\n');
}

/** Gemini's text without markdown symbols (the chat shows plain text). */
function plain(text) {
  return String(text)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*[*-]\s+/gm, '• ')
    .replace(/\*(\S[^*]*?)\*/g, '$1')
    .trim();
}

async function askGemini(message, history) {
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const system = 'You are the MoveMate Assistant on the MoveMate website, a home and office relocation platform in Dhaka, Bangladesh. '
    + 'Answer only questions about MoveMate, moving house or office in Dhaka, and how to use this website, using ONLY the facts below. '
    + 'If something is not in the facts, say you are not sure and suggest the instant estimate or contacting the agency. Never invent prices, '
    + 'phone numbers, discounts or features. For unrelated topics, politely say you can only help with MoveMate and moving. '
    + 'Reply in the language the user writes in (English, Bangla or Banglish). Keep answers under 120 words, plain text, no markdown headings. '
    + 'Never ask for passwords, card numbers or PINs.\n\nFACTS:\n'
    + await knowledge();
  const contents = [
    ...history.map((m) => ({ role: m.from === 'user' ? 'user' : 'model', parts: [{ text: m.text }] })),
    { role: 'user', parts: [{ text: message }] },
  ];
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.3, maxOutputTokens: 400 },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Gemini answered ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!text) throw new Error('Gemini returned no text');
  return plain(text);
}

const FALLBACK = 'Sorry, I can only answer common questions about MoveMate. Try one of these, or tap "Get an instant estimate" for a price.';

/**
 * Answers one chat message.
 * input: { questionId?, message?, history?: [{ from: 'user'|'bot', text }] }
 * returns: { answer, source: 'faq'|'ai'|'fallback', action?, suggestions }
 */
async function reply({ questionId, message, history = [] }) {
  const picked = questionId ? byId.get(questionId) : null;
  if (picked) {
    return { answer: await picked.answer(), source: 'faq', action: picked.action, suggestions: suggestionsAfter(picked.id) };
  }
  const found = match(message);
  if (mode() === 'ai') {
    try {
      return { answer: await askGemini(message, history), source: 'ai', action: found?.action, suggestions: suggestionsAfter(found?.id) };
    } catch (err) {
      console.error(`Chat: ${err.message}. Using the built-in answers instead.`);
    }
  }
  if (found) return { answer: await found.answer(), source: 'faq', action: found.action, suggestions: suggestionsAfter(found.id) };
  return { answer: FALLBACK, source: 'fallback', action: 'estimate', suggestions: QUICK.slice(0, 4).map((id) => ({ id, question: byId.get(id).question })) };
}

const quickQuestions = () => QUICK.map((id) => ({ id, question: byId.get(id).question }));

module.exports = { reply, quickQuestions, mode, match, FAQ };
