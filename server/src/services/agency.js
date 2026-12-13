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

/**
 * What an agency still needs before customers can find it in matching:
 * verified by the admin, a base area, at least one usable truck and one verified driver.
 * (Matching also needs a truck big enough and free on the move date.)
 */
function readinessFrom(row) {
  const steps = [
    { key: 'verified', done: row.verification_status === 'verified', label: 'Verified by MoveMate',
      hint: row.verification_status === 'rejected' ? `Rejected: ${row.verification_note || 'see notifications'}. Update your documents and contact support.` : 'Upload your trade licence in Profile; the admin reviews it.' },
    { key: 'baseArea', done: Boolean(row.base_area), label: 'Base area set', hint: 'In Profile, choose where your trucks start from.' },
    { key: 'vehicles', done: Number(row.usable_vehicles) > 0, label: 'At least one truck', hint: 'In Fleet & Crew, add a vehicle that is not in maintenance.' },
    { key: 'drivers', done: Number(row.verified_drivers) > 0, label: 'At least one verified driver',
      hint: Number(row.pending_drivers) > 0 ? 'Your driver is waiting for MoveMate verification.' : 'In Fleet & Crew, add a driver; MoveMate verifies the licence.' },
  ];
  return { ready: steps.every((s) => s.done), steps };
}

/** SQL columns used by readinessFrom (alias of the agencies table: a). */
const READINESS_COLUMNS = `
  a.verification_status, a.verification_note, a.base_area,
  (SELECT count(*) FROM vehicles v WHERE v.agency_id = a.id AND v.status <> 'maintenance') AS usable_vehicles,
  (SELECT count(*) FROM drivers d JOIN users u ON u.id = d.user_id
    WHERE d.agency_id = a.id AND d.verification_status = 'verified' AND u.is_active) AS verified_drivers,
  (SELECT count(*) FROM drivers d WHERE d.agency_id = a.id AND d.verification_status = 'pending') AS pending_drivers`;

async function agencyReadiness(agencyId) {
  const { rows } = await db.query(`SELECT ${READINESS_COLUMNS} FROM agencies a WHERE a.id = $1`, [agencyId]);
  return rows[0] ? readinessFrom(rows[0]) : null;
}

module.exports = { myAgencyId, requireAgency, readinessFrom, agencyReadiness, READINESS_COLUMNS };
