// Push notifications through Firebase Cloud Messaging (FCM HTTP v1 API) - PB-12.
//
// Optional: set FIREBASE_SERVICE_ACCOUNT_FILE in server/.env to the path of the
// service-account JSON downloaded from Firebase (Project settings → Service accounts).
// Without it, push is switched off and users still get in-app notifications in real time.
//
// The OAuth token is signed with Node's built-in crypto, so no Firebase package is needed.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../db');

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
let fetchImpl = (...args) => fetch(...args); // replaced in tests
let account;       // parsed service account, or null when push is off
let cachedToken;   // { value, expiresAt }

function loadAccount() {
  if (account !== undefined) return account;
  const file = process.env.FIREBASE_SERVICE_ACCOUNT_FILE;
  account = null;
  if (!file) return account;
  try {
    const json = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8'));
    if (!json.client_email || !json.private_key || !json.project_id) throw new Error('missing client_email, private_key or project_id');
    account = json;
  } catch (err) {
    console.warn(`Push notifications are off: cannot read FIREBASE_SERVICE_ACCOUNT_FILE (${err.message}).`);
  }
  return account;
}

const enabled = () => Boolean(loadAccount());

const b64url = (input) => Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** A signed JWT that Google exchanges for an access token. */
function signedJwt(acc, now = Math.floor(Date.now() / 1000)) {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: acc.client_email, scope: SCOPE, aud: acc.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }));
  const signature = crypto.createSign('RSA-SHA256').update(`${header}.${claims}`).sign(acc.private_key);
  return `${header}.${claims}.${b64url(signature)}`;
}

async function accessToken(acc) {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60000) return cachedToken.value;
  const res = await fetchImpl(acc.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedJwt(acc) }).toString(),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Google OAuth ${res.status}`);
  const body = await res.json();
  cachedToken = { value: body.access_token, expiresAt: Date.now() + (body.expires_in || 3600) * 1000 };
  return cachedToken.value;
}

/**
 * Sends one notification to all devices of a user. Never throws.
 * Returns 'sent', 'no_device', 'off' or 'failed' (saved on the notification row).
 */
async function sendToUser(userId, { title, body, bookingId, notificationId }) {
  const acc = loadAccount();
  if (!acc) return 'off';
  try {
    const { rows } = await db.query('SELECT token FROM push_tokens WHERE user_id = $1', [userId]);
    if (rows.length === 0) return 'no_device';
    const bearer = await accessToken(acc);
    let sent = 0;
    for (const { token } of rows) {
      const res = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${acc.project_id}/messages:send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: JSON.stringify({
          message: {
            token,
            notification: { title, body },
            data: { bookingId: String(bookingId || ''), notificationId: String(notificationId || '') },
            webpush: { fcm_options: { link: '/' }, headers: { Urgency: 'high' } },
            android: { priority: 'high' },
          },
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) sent += 1;
      else if (res.status === 404 || res.status === 400) {
        // The browser or phone unsubscribed: forget the token.
        await db.query('DELETE FROM push_tokens WHERE token = $1', [token]);
      }
    }
    return sent > 0 ? 'sent' : 'failed';
  } catch (err) {
    console.warn(`Push failed: ${err.message}`);
    return 'failed';
  }
}

/** Firebase settings for the web app (public values only). */
function webConfig() {
  if (!enabled()) return { enabled: false };
  let firebase = null;
  try {
    firebase = process.env.FIREBASE_WEB_CONFIG ? JSON.parse(process.env.FIREBASE_WEB_CONFIG) : null;
  } catch {
    firebase = null;
  }
  const vapidKey = process.env.FIREBASE_VAPID_KEY || null;
  return { enabled: Boolean(firebase && vapidKey), firebase, vapidKey };
}

// Test helpers
function _setFetch(fn) { fetchImpl = fn; }
function _reset() { account = undefined; cachedToken = undefined; }

module.exports = { enabled, sendToUser, webConfig, signedJwt, _setFetch, _reset };
