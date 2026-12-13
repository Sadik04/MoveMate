// Sprint 4 (PB-08): agency profile, trade licence, fleet and crew (screens A4, A5).
const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
const { requireAgency } = require('../services/agency');
const { AREAS, SERVICE_ZONES, VEHICLES, areaById } = require('../data/catalog');
const bcrypt = require('bcryptjs');
const { normalizePhone, hasErrors, validateRegister } = require('../utils/validation');
const { notify } = require('../services/bookings');
const { UUID_RE } = require('../utils/estimateValidation');

const router = express.Router();
const staff = [authenticate, authorize('agency_staff'), requireAgency];

const VEHICLE_TYPES = VEHICLES.map((v) => v.type);
const VEHICLE_STATUSES = ['available', 'on_job', 'maintenance'];
const DOC_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const MAX_DOC_BYTES = 5 * 1024 * 1024;

async function profileOf(agencyId) {
  const { rows } = await db.query(
    `SELECT id, name, phone, address, service_areas, verification_status, rating, rating_count,
            base_area, crew_available, updated_at
       FROM agencies WHERE id = $1`,
    [agencyId],
  );
  const a = rows[0];
  const docs = await db.query(
    `SELECT id, doc_type, file_name, mime_type, size_bytes, uploaded_at
       FROM agency_documents WHERE agency_id = $1 ORDER BY uploaded_at DESC`,
    [agencyId],
  );
  return {
    id: a.id,
    name: a.name,
    phone: a.phone,
    address: a.address,
    serviceAreas: a.service_areas,
    baseArea: a.base_area,
    verificationStatus: a.verification_status,
    rating: Number(a.rating),
    ratingCount: a.rating_count,
    crewAvailable: a.crew_available,
    documents: docs.rows.map((d) => ({
      id: d.id, type: d.doc_type, fileName: d.file_name, mimeType: d.mime_type, sizeBytes: d.size_bytes, uploadedAt: d.uploaded_at,
    })),
  };
}

/** GET /api/agency/profile  (A5) */
router.get('/agency/profile', staff, async (req, res) => {
  res.json({
    profile: await profileOf(req.agencyId),
    options: { serviceZones: SERVICE_ZONES, areas: AREAS.map(({ id, name }) => ({ id, name })) },
  });
});

/** PATCH /api/agency/profile  Body: { name?, phone?, address?, serviceAreas?: [], baseArea? } */
router.patch('/agency/profile', staff, async (req, res) => {
  const b = req.body || {};
  const fields = {};
  const updates = {};

  if (b.name !== undefined) {
    const name = String(b.name).trim();
    if (name.length < 2 || name.length > 120) fields.name = 'Agency name must be 2-120 characters.';
    else updates.name = name;
  }
  if (b.phone !== undefined) {
    const phone = normalizePhone(b.phone);
    if (!phone) fields.phone = 'Enter a Bangladeshi mobile number, e.g. 017XXXXXXXX.';
    else updates.phone = phone;
  }
  if (b.address !== undefined) {
    const address = String(b.address).trim();
    if (address.length < 5 || address.length > 200) fields.address = 'Enter the office address (5-200 characters).';
    else updates.address = address;
  }
  if (b.serviceAreas !== undefined) {
    const list = Array.isArray(b.serviceAreas) ? [...new Set(b.serviceAreas)] : null;
    if (!list || list.length === 0 || list.some((z) => !SERVICE_ZONES.includes(z))) {
      fields.serviceAreas = 'Choose at least one service area.';
    } else updates.service_areas = list;
  }
  if (b.baseArea !== undefined) {
    const area = areaById.get(b.baseArea);
    if (!area) fields.baseArea = 'Choose where your trucks start from.';
    else Object.assign(updates, { base_area: area.id, base_lat: area.lat, base_lng: area.lng });
  }
  if (hasErrors(fields)) return res.status(400).json({ error: 'Validation failed', message: 'Please fix the highlighted fields.', fields });
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Bad Request', message: 'Nothing to update.' });

  const cols = Object.keys(updates);
  await db.query(
    `UPDATE agencies SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`,
    [req.agencyId, ...cols.map((c) => updates[c])],
  );
  res.json({ profile: await profileOf(req.agencyId) });
});

/**
 * POST /api/agency/documents  Body: { fileName, mimeType, dataBase64, type?: 'trade_licence' }
 * PDF, JPG or PNG up to 5 MB.
 */
router.post('/agency/documents', staff, async (req, res) => {
  const { fileName, mimeType, dataBase64 } = req.body || {};
  const name = String(fileName || '').trim().replace(/[^\w.\- ()]/g, '_').slice(0, 200);
  if (!name) return res.status(400).json({ error: 'Validation failed', message: 'File name is missing.' });
  if (!DOC_TYPES[mimeType]) {
    return res.status(400).json({ error: 'Validation failed', message: 'Upload a PDF, JPG or PNG file.' });
  }
  let bytes;
  try {
    bytes = Buffer.from(String(dataBase64 || ''), 'base64');
  } catch {
    bytes = Buffer.alloc(0);
  }
  if (bytes.length === 0) return res.status(400).json({ error: 'Validation failed', message: 'The file is empty.' });
  if (bytes.length > MAX_DOC_BYTES) return res.status(413).json({ error: 'Too Large', message: 'The file must be 5 MB or smaller.' });

  const { rows } = await db.query(
    `INSERT INTO agency_documents (agency_id, doc_type, file_name, mime_type, size_bytes, data, uploaded_by)
     VALUES ($1, 'trade_licence', $2, $3, $4, decode($5, 'base64'), $6)
     RETURNING id, file_name, mime_type, size_bytes, uploaded_at`,
    [req.agencyId, name, mimeType, bytes.length, bytes.toString('base64'), req.user.id],
  );
  const d = rows[0];
  // Keep the latest licence on the agency record too (the admin checks it in Sprint 6).
  await db.query('UPDATE agencies SET trade_licence_url = $2 WHERE id = $1', [req.agencyId, `/api/agency/documents/${d.id}/file`]);
  res.status(201).json({
    document: { id: d.id, type: 'trade_licence', fileName: d.file_name, mimeType: d.mime_type, sizeBytes: d.size_bytes, uploadedAt: d.uploaded_at },
  });
});

/** GET /api/agency/documents/:id/file  (staff of that agency, or admin) */
router.get('/agency/documents/:id/file', authenticate, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'Document not found.' });
  const { rows } = await db.query(
    "SELECT agency_id, file_name, mime_type, encode(data, 'base64') AS data FROM agency_documents WHERE id = $1",
    [req.params.id],
  );
  const doc = rows[0];
  let allowed = doc && req.user.role === 'admin';
  if (doc && !allowed && req.user.role === 'agency_staff') {
    const s = await db.query('SELECT 1 FROM agency_staff WHERE user_id = $1 AND agency_id = $2', [req.user.id, doc.agency_id]);
    allowed = s.rows.length > 0;
  }
  if (!allowed) return res.status(404).json({ error: 'Not Found', message: 'Document not found.' });
  res.set('Content-Type', doc.mime_type);
  res.set('Content-Disposition', `inline; filename="${doc.file_name}"`);
  return res.end(Buffer.from(doc.data, 'base64'));
});

// ---------------------------------------------------------------- fleet (A4)

function toVehicle(v) {
  return {
    id: v.id,
    plateNo: v.plate_no,
    type: v.type,
    label: VEHICLES.find((x) => x.type === v.type)?.label,
    capacityM3: Number(v.capacity_m3),
    status: v.status,
    location: v.current_lat === null ? null : { lat: Number(v.current_lat), lng: Number(v.current_lng), updatedAt: v.location_updated_at },
    nextJob: v.next_booking_no ? { bookingNo: `MM-${v.next_booking_no}`, moveDate: v.next_move_date } : null,
    updatedAt: v.updated_at,
  };
}

/** GET /api/agency/fleet  - vehicles, drivers, crew */
router.get('/agency/fleet', staff, async (req, res) => {
  const [vehicles, drivers, agency] = await Promise.all([
    db.query(
      `SELECT v.*, nb.booking_no AS next_booking_no, nb.move_date AS next_move_date
         FROM vehicles v
         LEFT JOIN LATERAL (
           SELECT booking_no, move_date FROM bookings
            WHERE vehicle_id = v.id AND status NOT IN ('cancelled', 'completed') AND move_date >= now() - interval '12 hours'
            ORDER BY move_date LIMIT 1
         ) nb ON true
        WHERE v.agency_id = $1
        ORDER BY v.created_at, v.plate_no`,
      [req.agencyId],
    ),
    db.query(
      `SELECT d.user_id, u.full_name, u.phone, d.license_no, d.verification_status, d.is_available
         FROM drivers d JOIN users u ON u.id = d.user_id
        WHERE d.agency_id = $1 AND u.is_active
        ORDER BY u.full_name`,
      [req.agencyId],
    ),
    db.query('SELECT crew_available FROM agencies WHERE id = $1', [req.agencyId]),
  ]);
  res.json({
    vehicles: vehicles.rows.map(toVehicle),
    drivers: drivers.rows.map((d) => ({
      id: d.user_id, name: d.full_name, phone: d.phone, licenseNo: d.license_no,
      verificationStatus: d.verification_status, isAvailable: d.is_available,
    })),
    crewAvailable: agency.rows[0].crew_available,
    options: { types: VEHICLES.map(({ type, label, capacityM3 }) => ({ type, label, capacityM3 })), statuses: VEHICLE_STATUSES },
  });
});

/**
 * POST /api/agency/drivers - add a driver to this agency.
 * New driver: { fullName, email, phone, licenseNo, password } creates the login (pending verification).
 * Driver who signed up on their own: { email } links them to this agency.
 */
router.post('/agency/drivers', staff, async (req, res) => {
  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Enter the driver\'s email.', fields: { email: 'Enter a valid email.' } });
  }
  const existing = await db.query(
    `SELECT u.id, u.full_name, u.role, d.agency_id, d.license_no, d.verification_status
       FROM users u LEFT JOIN drivers d ON d.user_id = u.id WHERE u.email = $1`,
    [email],
  );
  const admins = (await db.query("SELECT id FROM users WHERE role = 'admin' AND is_active")).rows.map((r) => r.id);
  const agencyName = (await db.query('SELECT name FROM agencies WHERE id = $1', [req.agencyId])).rows[0].name;

  if (existing.rows[0]) {
    const u = existing.rows[0];
    if (u.role !== 'driver') return res.status(409).json({ error: 'Conflict', message: 'This email belongs to an account that is not a driver.' });
    if (u.agency_id === req.agencyId) return res.status(409).json({ error: 'Conflict', message: `${u.full_name} is already in your team.` });
    if (u.agency_id) return res.status(409).json({ error: 'Conflict', message: `${u.full_name} already works for another agency.` });
    await db.withTransaction(async (client) => {
      await client.query('UPDATE drivers SET agency_id = $2 WHERE user_id = $1', [u.id, req.agencyId]);
      await notify(client, [u.id], 'You joined an agency', `${agencyName} added you as a driver.`, null);
    });
    return res.status(201).json({ driver: { id: u.id, name: u.full_name, licenseNo: u.license_no, verificationStatus: u.verification_status }, linked: true });
  }

  const { errors, data } = validateRegister({ ...b, email, role: 'driver' });
  if (hasErrors(errors)) return res.status(400).json({ error: 'Validation failed', message: 'Please check the driver details.', fields: errors });
  const passwordHash = await bcrypt.hash(data.password, 12);
  let driver;
  try {
    driver = await db.withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO users (full_name, email, phone, password_hash, role) VALUES ($1, $2, $3, $4, 'driver') RETURNING id, full_name`,
        [data.fullName, data.email, data.phone, passwordHash],
      );
      await client.query(
        "INSERT INTO drivers (user_id, agency_id, license_no, verification_status) VALUES ($1, $2, $3, 'pending')",
        [rows[0].id, req.agencyId, data.licenseNo],
      );
      await notify(client, admins, 'Driver to verify', `${agencyName} added ${data.fullName} (licence ${data.licenseNo}).`, null);
      return { id: rows[0].id, name: rows[0].full_name, licenseNo: data.licenseNo, verificationStatus: 'pending' };
    });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Conflict', message: 'That phone number or licence is already registered.' });
    throw err;
  }
  return res.status(201).json({ driver, created: true });
});

/** POST /api/agency/vehicles  Body: { plateNo, type, capacityM3 } */
router.post('/agency/vehicles', staff, async (req, res) => {
  const b = req.body || {};
  const fields = {};
  const plateNo = String(b.plateNo || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (plateNo.length < 5 || plateNo.length > 30 || !/^[A-Z0-9][A-Z0-9 -]+$/.test(plateNo)) {
    fields.plateNo = 'Enter the number plate, e.g. DHA-METRO-T 11-2345.';
  }
  if (!VEHICLE_TYPES.includes(b.type)) fields.type = 'Choose the vehicle type.';
  const capacity = Number(b.capacityM3);
  if (!(capacity >= 1 && capacity <= 60)) fields.capacityM3 = 'Capacity must be between 1 and 60 m³.';
  if (hasErrors(fields)) return res.status(400).json({ error: 'Validation failed', message: 'Please fix the highlighted fields.', fields });

  const base = await db.query('SELECT base_lat, base_lng FROM agencies WHERE id = $1', [req.agencyId]);
  try {
    const { rows } = await db.query(
      `INSERT INTO vehicles (agency_id, plate_no, type, capacity_m3, status, current_lat, current_lng, location_updated_at)
       VALUES ($1, $2, $3, $4, 'available', $5, $6, now()) RETURNING *`,
      [req.agencyId, plateNo, b.type, capacity, base.rows[0].base_lat, base.rows[0].base_lng],
    );
    return res.status(201).json({ vehicle: toVehicle(rows[0]) });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Conflict', message: 'A vehicle with this number plate already exists.', fields: { plateNo: 'Already registered.' } });
    }
    throw err;
  }
});

/** PATCH /api/agency/vehicles/:id  Body: { status }  (Available / On job / Maintenance) */
router.patch('/agency/vehicles/:id', staff, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'Vehicle not found.' });
  const status = req.body?.status;
  if (!VEHICLE_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Status must be available, on_job or maintenance.', fields: { status: 'Invalid status.' } });
  }
  const { rows } = await db.query(
    'UPDATE vehicles SET status = $3 WHERE id = $1 AND agency_id = $2 RETURNING *',
    [req.params.id, req.agencyId, status],
  );
  if (!rows[0]) return res.status(404).json({ error: 'Not Found', message: 'Vehicle not found.' });
  return res.json({ vehicle: toVehicle(rows[0]) });
});

/** PATCH /api/agency/crew  Body: { crewAvailable } */
router.patch('/agency/crew', staff, async (req, res) => {
  const n = Number(req.body?.crewAvailable);
  if (!Number.isInteger(n) || n < 0 || n > 200) {
    return res.status(400).json({ error: 'Validation failed', message: 'Crew must be a whole number from 0 to 200.', fields: { crewAvailable: 'Invalid number.' } });
  }
  await db.query('UPDATE agencies SET crew_available = $2 WHERE id = $1', [req.agencyId, n]);
  return res.json({ crewAvailable: n });
});

module.exports = router;
