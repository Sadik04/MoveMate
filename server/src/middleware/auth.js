const db = require('../db');
const { verifyToken } = require('../utils/tokens');

/** Release 1.3: a login made before the last password change (e.g. on a lost phone) no longer works. */
function issuedBeforePasswordChange(payload, user) {
  if (!user.password_changed_at || !payload.iat) return false;
  return payload.iat < Math.floor(new Date(user.password_changed_at).getTime() / 1000);
}

/**
 * Requires a valid "Authorization: Bearer <token>" header.
 * Loads the user from the database so suspended accounts and role changes take effect at once.
 */
async function authenticate(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Unauthorized', message: 'Please log in to continue.' });
  }

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    const message = err.name === 'TokenExpiredError'
      ? 'Your session has expired. Please log in again.'
      : 'Invalid login token. Please log in again.';
    return res.status(401).json({ error: 'Unauthorized', message });
  }

  if (payload.purpose || payload.aud) {
    // A download-link token is not a login.
    return res.status(401).json({ error: 'Unauthorized', message: 'Invalid login token. Please log in again.' });
  }

  const { rows } = await db.query(
    'SELECT id, full_name, email, phone, role, is_active, email_verified, password_changed_at, created_at FROM users WHERE id = $1',
    [payload.sub],
  );
  const user = rows[0];
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized', message: 'Account not found. Please log in again.' });
  }
  if (issuedBeforePasswordChange(payload, user)) {
    return res.status(401).json({ error: 'Unauthorized', message: 'Your password was changed. Please log in again.' });
  }
  if (!user.is_active) {
    return res.status(403).json({ error: 'Forbidden', message: 'This account has been suspended. Contact support.' });
  }

  req.user = user;
  return next();
}

/** Allows only the listed roles, e.g. authorize('admin') or authorize('agency_staff', 'admin'). */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Forbidden',
        message: `Your role (${req.user ? req.user.role : 'guest'}) cannot access this resource.`,
      });
    }
    return next();
  };
}

/**
 * Like authenticate, but never blocks: guests continue without req.user.
 * Used by the guest estimate (PB-02), which saves the customer id when logged in.
 */
async function optionalAuthenticate(req, res, next) {
  const [scheme, token] = (req.get('authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) return next();
  try {
    const payload = verifyToken(token);
    const { rows } = await db.query(
      'SELECT id, full_name, email, phone, role, is_active, email_verified, password_changed_at, created_at FROM users WHERE id = $1',
      [payload.sub],
    );
    if (rows[0] && rows[0].is_active && !issuedBeforePasswordChange(payload, rows[0])) req.user = rows[0];
  } catch {
    /* invalid or expired token: treat as a guest */
  }
  return next();
}

module.exports = { authenticate, authorize, optionalAuthenticate };
