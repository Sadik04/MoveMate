const db = require('../db');

/** The agency id of a staff account, or null. */
async function myAgencyId(userId) {
  const { rows } = await db.query('SELECT agency_id FROM agency_staff WHERE user_id = $1', [userId]);
  return rows[0]?.agency_id || null;
}

/** Middleware: needs an agency_staff user linked to an agency. Sets req.agencyId. */
async function requireAgency(req, res, next) {
  const agencyId = await myAgencyId(req.user.id);
  if (!agencyId) return res.status(404).json({ error: 'Not Found', message: 'No agency linked to this account.' });
  req.agencyId = agencyId;
  return next();
}

module.exports = { myAgencyId, requireAgency };
