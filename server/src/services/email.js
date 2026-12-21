// Sends emails through Brevo's HTTPS API (free plan: 300 emails a day).
// Render's free web services block the normal email ports (SMTP 25/465/587),
// so MoveMate uses the provider's web API on port 443 instead. No extra npm package.
//
// Settings (server/.env locally, Environment on Render):
//   BREVO_API_KEY   - Brevo → SMTP & API → API keys → Generate a new API key
//   EMAIL_FROM      - a sender address you verified in Brevo (Senders, domains & IPs)
//   EMAIL_FROM_NAME - optional, defaults to "MoveMate"
//
// Without BREVO_API_KEY the email is not sent: on a laptop the code is printed in the
// server window (and returned to the app so you can test); see services/emailVerification.js.

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

function isConfigured() {
  return Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);
}

/**
 * Sends one email. Resolves true when the provider accepted it, false otherwise
 * (the reason is logged; the caller decides what to tell the user).
 */
async function sendEmail({ to, toName, subject, text, html }) {
  if (!isConfigured()) return false;
  try {
    const res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: process.env.EMAIL_FROM, name: process.env.EMAIL_FROM_NAME || 'MoveMate' },
        to: [{ email: to, ...(toName ? { name: toName } : {}) }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error(`Email to ${to} was not sent: Brevo answered ${res.status} ${detail.slice(0, 200)}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`Email to ${to} was not sent: ${err.message}`);
    return false;
  }
}

module.exports = { sendEmail, isConfigured };
