# MoveMate Assistant: website chat (release 1.2)

A chat button, **Ask MoveMate**, in the bottom-right corner of the website. It answers common questions so visitors quickly understand what MoveMate does. It is shown to visitors (login, sign-up and estimate pages) and to logged-in customers. Agency, driver and admin pages don't show it.

## What it can answer
| Quick question | Answer comes from |
|---|---|
| What is MoveMate? / How does it work? | Fixed text |
| How is the price calculated? | The real pricing rules (`server/src/data/catalog.js`) |
| Which areas do you cover? | The real list of Dhaka areas |
| Which moving agencies can I book? | **Live** from the database: verified agencies with their ratings |
| How do I pay? / Can I track my move live? | Fixed text (20 % advance, bKash/Nagad/card/cash; live map) |

It also covers vehicles and packers, heavy items, verification and safety, invoices, sign-up, cancelling, and joining as an agency. Answers can show a button that opens the right page, such as **Get an instant estimate**, **Create an account** or **Track my move**.

## Free in both modes
`GET /api/health` shows `chatbot`:

| Mode | When | How typed questions are answered |
|---|---|---|
| `faq` | No `GEMINI_API_KEY` (default) | Keyword matching on the built-in answers, including some Banglish ("koto taka") |
| `ai` | `GEMINI_API_KEY` is set | **Google Gemini** (free tier) answers in the user's language, using only MoveMate's facts. Quick-question buttons still use the built-in answers, so they use no quota |

If Gemini fails or its free daily quota runs out, the chat switches to the built-in answers by itself.

Limits: 20 messages a minute per visitor (`CHAT_RATE_LIMIT`), and 500 characters per message.

## Turn on AI answers (optional, about 5 minutes)
1. Go to https://aistudio.google.com and sign in with a Google account → **Get API key** → **Create API key**. No card is needed for the free tier.
2. Add it on Render: **movemate → Environment → Add environment variable** → `GEMINI_API_KEY` = the key → **Save, rebuild and deploy**.
3. Check that `https://<your-app>.onrender.com/api/health` shows `"chatbot":"ai"`, and that the chat header says **AI answers**.

Notes:
- Never put the key in code or GitHub; it belongs only in Render's Environment tab (or in `server/.env` to test on a laptop).
- On the free tier, Google may use prompts to improve its products. Don't type personal data into the chat. The assistant never asks for it.
- `GEMINI_MODEL` changes the model (default `gemini-flash-lite-latest`, Google's always-current light model).

## Files
| File | What |
|---|---|
| `server/src/services/chatbot.js` | Answers, keyword matching, Gemini call and fall-back |
| `server/src/routes/chat.js` | `GET /api/chat/questions`, `POST /api/chat` |
| `web/src/components/ChatWidget.jsx` | The chat window |
| `server/tests/chatbot.test.js` | 11 tests (Gemini is simulated; no real calls) |
