// Keeps the login token between page reloads. Storage can be blocked
// (private mode), so every access is wrapped in try/catch.
const KEY = 'movemate.session';

export function loadSession() {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    /* ignore: session just won't survive a reload */
  }
}

export function clearSession() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
