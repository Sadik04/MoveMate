// Sprint 5 (PB-11): live truck position and ETA for one booking.
const db = require('../db');
const { getRoute, haversineKm } = require('./distance');
const { TRANSIT_STEPS, TRANSIT_LABEL, TRACKING_STATUSES } = require('./bookings');

// With a Google key, recalculate the live-traffic ETA at most every 20 s per trip
// (positions arrive every 5–10 s; this keeps the Google bill tiny).
const GOOGLE_MIN_INTERVAL_MS = 20000;

const num = (v) => (v === null || v === undefined ? null : Number(v));

async function getSession(bookingId, client = db) {
  const { rows } = await client.query('SELECT * FROM tracking_sessions WHERE booking_id = $1', [bookingId]);
  return rows[0] || null;
}

/** Where the truck is heading next. */
const targetFor = (status) => (status === 'in_transit' ? 'dropoff' : 'pickup');

/** Calculates distance and ETA from a position to the booking's next stop. */
async function calcEta(booking, position, status) {
  const target = targetFor(status);
  if (status === 'arrived_at_pickup') return { target, etaMin: 0, distanceKm: 0, source: 'arrived', polyline: null };
  const to = booking[target];
  if (!position || position.lat === null || to.lat === null) return { target, etaMin: null, distanceKm: null, source: null, polyline: null };
  const near = Math.abs(position.lat - to.lat) < 0.0015 && Math.abs(position.lng - to.lng) < 0.0015; // ~150 m
  if (near) return { target, etaMin: 0, distanceKm: 0, source: 'arrived', polyline: null };
  const route = await getRoute(position, to, { polyline: true });
  return { target, etaMin: route.durationMin, distanceKm: route.distanceKm, source: route.source, polyline: route.polyline || null };
}

/**
 * Saves a new truck position (and a fresh ETA) for the booking's session.
 * position may carry GPS details from the phone: heading (°), speedKmh, accuracyM, source ('device' | 'demo').
 */
async function recordPosition(client, booking, position, status, { force = false } = {}) {
  const session = await getSession(booking.id, client);
  const lastCalc = session?.eta_calc_at ? new Date(session.eta_calc_at).getTime() : 0;
  // A jump of more than 500 m (e.g. the phone's first real GPS fix) always gets a fresh route.
  const jumped = position && session?.last_lat !== null && session?.last_lat !== undefined
    && haversineKm(position, { lat: num(session.last_lat), lng: num(session.last_lng) }) > 0.5;
  const throttled = !force && !jumped && process.env.GOOGLE_MAPS_API_KEY && session?.eta_source === 'google'
    && Date.now() - lastCalc < GOOGLE_MIN_INTERVAL_MS && session.target === targetFor(status);
  const eta = throttled
    ? { target: session.target, etaMin: session.eta_min, distanceKm: num(session.distance_km), source: session.eta_source, polyline: session.route_polyline, reused: true }
    : await calcEta(booking, position, status);
  const gps = position || {};

  await client.query(
    `INSERT INTO tracking_sessions (booking_id, vehicle_id, last_lat, last_lng, target, eta_min, distance_km, eta_source, eta, eta_calc_at,
                                    route_polyline, heading, speed_kmh, accuracy_m, gps_source, updated_at, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
             CASE WHEN $6::int IS NULL THEN NULL ELSE now() + make_interval(mins => $6::int) END,
             CASE WHEN $9 THEN $10::timestamptz ELSE now() END, $11, $12, $13, $14, $15, now(), true)
     ON CONFLICT (booking_id) DO UPDATE SET
       vehicle_id = EXCLUDED.vehicle_id, last_lat = EXCLUDED.last_lat, last_lng = EXCLUDED.last_lng,
       target = EXCLUDED.target, eta_min = EXCLUDED.eta_min, distance_km = EXCLUDED.distance_km,
       eta_source = EXCLUDED.eta_source, eta = EXCLUDED.eta, eta_calc_at = EXCLUDED.eta_calc_at,
       route_polyline = EXCLUDED.route_polyline, heading = EXCLUDED.heading, speed_kmh = EXCLUDED.speed_kmh,
       accuracy_m = EXCLUDED.accuracy_m, gps_source = EXCLUDED.gps_source,
       updated_at = now(), is_active = true, ended_at = NULL`,
    [booking.id, booking.assignment?.vehicle.id || null, position?.lat ?? null, position?.lng ?? null,
      eta.target, eta.etaMin, eta.distanceKm, eta.source, Boolean(throttled), session?.eta_calc_at || null,
      eta.polyline || null, gps.heading ?? null, gps.speedKmh ?? null, gps.accuracyM ?? null, gps.source || null],
  );
  if (position && booking.assignment?.vehicle.id) {
    await client.query(
      'UPDATE vehicles SET current_lat = $2, current_lng = $3, location_updated_at = now() WHERE id = $1',
      [booking.assignment.vehicle.id, position.lat, position.lng],
    );
  }
  return eta;
}

/** Last known position of the booking's truck. */
async function truckPosition(booking, client = db) {
  const session = await getSession(booking.id, client);
  if (session?.last_lat !== null && session?.last_lat !== undefined) {
    return { lat: num(session.last_lat), lng: num(session.last_lng), updatedAt: session.updated_at };
  }
  if (!booking.assignment) return null;
  const { rows } = await client.query(
    `SELECT COALESCE(v.current_lat, a.base_lat) AS lat, COALESCE(v.current_lng, a.base_lng) AS lng, v.location_updated_at
       FROM vehicles v JOIN agencies a ON a.id = v.agency_id WHERE v.id = $1`,
    [booking.assignment.vehicle.id],
  );
  return rows[0] ? { lat: num(rows[0].lat), lng: num(rows[0].lng), updatedAt: rows[0].location_updated_at } : null;
}

/** The screen data for C9 Live Tracking (and the driver's D3 map). */
async function trackingView(booking) {
  const session = await getSession(booking.id);
  const current = TRANSIT_STEPS.indexOf(booking.status);
  return {
    bookingId: booking.id,
    bookingNo: booking.bookingNo,
    active: TRACKING_STATUSES.includes(booking.status),
    status: booking.status,
    steps: TRANSIT_STEPS.map((key, i) => ({ key, label: TRANSIT_LABEL[key], done: i < current || booking.status === 'completed', current: i === current })),
    truck: session && session.last_lat !== null
      ? {
        lat: num(session.last_lat), lng: num(session.last_lng), updatedAt: session.updated_at,
        heading: session.heading, speedKmh: num(session.speed_kmh), accuracyM: session.accuracy_m, gpsSource: session.gps_source,
        plateNo: booking.assignment?.vehicle.plateNo, label: booking.assignment?.vehicle.label,
      }
      : null,
    // Road route from the truck to its next stop (Google Routes API), or null without a key.
    route: session?.route_polyline ? { polyline: session.route_polyline, source: 'google' } : null,
    pickup: booking.pickup,
    dropoff: booking.dropoff,
    target: session?.target || 'pickup',
    eta: session ? {
      minutes: session.eta_min, distanceKm: num(session.distance_km), source: session.eta_source,
      arriveBy: session.eta, updatedAt: session.eta_calc_at,
    } : null,
    driver: booking.assignment?.driver || null,
    agency: booking.agency,
    moveDate: booking.moveDate,
    moveTime: booking.moveTime,
  };
}

async function endSession(client, bookingId) {
  await client.query('UPDATE tracking_sessions SET is_active = false, ended_at = now(), updated_at = now() WHERE booking_id = $1', [bookingId]);
}

module.exports = { recordPosition, truckPosition, trackingView, endSession, getSession, calcEta };
