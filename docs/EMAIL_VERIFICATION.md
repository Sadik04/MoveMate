# Email verification at sign-up (release 1.1)

A new account must confirm its email address before it can log in.

## How it works
1. The user signs up on the website or the mobile app.
2. MoveMate creates the account (not verified yet) and emails a **6-digit code**.
3. The app shows **Check your email**. The user types the code → the email is verified and the user is logged in.
4. If the user closes the app and logs in later without verifying, the app asks for the code again and sends a new one.

Rules:
- A code works for **10 minutes** and for **5 tries**. After that, the user taps **Send a new code**.
- A new code can be sent **once a minute**.
- Only a keyed hash of the code is stored in the database (`email_codes` table), never the code itself.
- Accounts made before this update (demo accounts, earlier sign-ups, drivers added by an agency) are already verified.

| Where | What |
|---|---|
| `server/src/services/email.js` | Sends email through Brevo's HTTPS API (no extra npm package) |
| `server/src/services/emailVerification.js` | Creates, sends and checks codes |
| `server/src/routes/auth.js` | `register`, `login`, new `verify-email` and `resend-code` |
| `server/db/schema.sql` | `users.email_verified`, `email_codes` table (release 1.1 section) |
| `web/src/components/VerifyEmail.jsx` | Code screen on the website |
| `mobile/src/components/VerifyEmail.js` | Code screen in the mobile app |
| `server/tests/verification.test.js` | 13 tests for the rules above |

## Three modes
`GET /api/health` shows which one is active as `emailVerification`:

| Mode | When | What happens |
|---|---|---|
| `email` | `BREVO_API_KEY` and `EMAIL_FROM` are set | The code is emailed |
| `console` | On a laptop without those settings | The code is printed in the server window and shown on the screen in an orange "Test mode" box |
| `off` | Deployed (`NODE_ENV=production`) without those settings | Sign-up works as before, with no code, so the live site never locks people out |

## Why Brevo, and not Gmail SMTP
Render's free web services block the normal email ports (SMTP 25, 465 and 587). MoveMate therefore sends email through **Brevo's web API** on the normal HTTPS port. Brevo's free plan allows **300 emails a day**, with no card.

## Set up Brevo (about 10 minutes)
1. Sign up at https://www.brevo.com (free plan).
2. Add and verify the sender address:
   - Open **Senders, domains & IPs → Senders → Add a sender**.
   - Use the team's email, for example the MoveMate Gmail.
   - Click the confirmation link that Brevo emails to that address.
3. Create the API key:
   - Open your profile menu (top right) → **SMTP & API → API keys → Generate a new API key**.
   - Name it `movemate-render` and copy it. It is shown only once.
4. Add both values on Render:
   - Open **movemate → Environment → Add environment variable**:
     - `BREVO_API_KEY` = the key
     - `EMAIL_FROM` = the verified sender email
     - `EMAIL_FROM_NAME` = `MoveMate` (optional)
   - Click **Save, rebuild and deploy**.
5. Check it:
   - `https://<your-app>.onrender.com/api/health` shows `"emailVerification":"email"`.
   - Sign up with a real email address. The code arrives within a minute; check **Spam** the first time.

Notes:
- Never put the API key in code or in GitHub. It belongs in Render's Environment tab, or in `server/.env` on a laptop if you want to test real emails locally.
- Emails sent from a Gmail address through Brevo can land in Spam. Mark the first one as "Not spam".
- **Android APK:** once verification is on, the old 1.0 APK cannot finish a sign-up, because it has no code screen. Logging in to existing accounts still works. Build a new APK (`npm run build:apk` in `mobile`); its home screen shows **MoveMate 1.1**.
