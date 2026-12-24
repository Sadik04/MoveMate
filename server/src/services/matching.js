// PB-04: smart agency recommendation.
// Lists only verified agencies that have enough free, big-enough vehicles on the
// move date, then ranks them by rating, distance to the pickup point and price.

const db = require('../db');
const { estimateRoad, haversineKm } = require('./distance');

const SERVICE_RADIUS_KM = 25;                                // agencies further than this are not offered
const WEIGHTS = { rating: 0.4, distance: 0.35, price: 0.25 }; // how much each factor counts in the score

const roundTo = (n, step) => Math.round(n / step) * step;

/** Scales values to 0..1. higherIsBetter=false flips it (e.g. lower price = better). */
function normalise(values, higherIsBetter) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return values.map((v) => {
    if (max === min) return 1;
    const x = (v - min) / (max - min);
    return higherIsBetter ? x : 1 - x;
  });
}

const SORTERS = {
  best: (a, b) => b.score - a.score,
  price: (a, b) => a.price - b.price || b.score - a.score,
  rating: (a, b) => b.rating - a.rating || b.score - a.score,
  distance: (a, b) => a.distanceKm - b.distanceKm || b.score - a.score,
};

/**
 * estimate: { loadM3, vehicleCount, priceMin, priceMax, pickup: {lat, lng} }
 * moveDate: 'YYYY-MM-DD'
 */
async function recommendAgencies(estimate, moveDate, sort = 'best') {
  const neededCapacity = estimate.loadM3 / estimate.vehicleCount;

  const { rows } = await db.query(
    `SELECT a.id, a.name, a.rating, a.rating_count, a.base_area, a.base_lat, a.base_lng, a.price_factor,
            count(v.id) FILTER (
              WHERE v.capacity_m3 >= $1
                AND v.status <> 'maintenance'
                AND NOT EXISTS (
                  SELECT 1 FROM bookings b
                   WHERE b.vehicle_id = v.id
                     AND b.move_date::date = $2::date
                     AND b.status NOT IN ('cancelled', 'completed'))
            ) AS free_vehicles,
            -- Bookings accepted for that day that have no truck assigned yet (Sprint 3) still use up a truck.
            (SELECT count(*) FROM bookings b2
              WHERE b2.agency_id = a.id AND b2.vehicle_id IS NULL
                AND b2.move_date::date = $2::date
                AND b2.status NOT IN ('cancelled', 'completed')
                AND b2.agency_response <> 'rejected') AS unassigned_bookings,
            -- An agency needs a verified, active driver to do the job.
            (SELECT count(*) FROM drivers d JOIN users u ON u.id = d.user_id
              WHERE d.agency_id = a.id AND d.verification_status = 'verified' AND u.is_active) AS drivers
       FROM agencies a
       LEFT JOIN vehicles v ON v.agency_id = a.id
      WHERE a.verification_status = 'verified'
      GROUP BY a.id`,
    [neededCapacity, moveDate],
  );
  const unverified = await db.query("SELECT count(*) AS n FROM agencies WHERE verification_status <> 'verified'");

  // notReady = verified but not set up yet (no base area or no verified driver), so it can't take jobs.
  const excluded = { unverified: Number(unverified.rows[0].n) || 0, notReady: 0, noFreeVehicle: 0, outOfArea: 0 };
  const midPrice = (estimate.priceMin + estimate.priceMax) / 2;
  if (!Number.isFinite(midPrice)) return { agencies: [], excluded }; // broken estimate: never offer a NaN price
  const candidates = [];

  for (const r of rows) {
    if (r.base_lat === null || r.base_lat === undefined || !(Number(r.drivers) > 0)) {
      excluded.notReady += 1;
      continue;
    }
    const base = { lat: Number(r.base_lat), lng: Number(r.base_lng) };
    if (haversineKm(base, estimate.pickup) > SERVICE_RADIUS_KM) {
      excluded.outOfArea += 1;
      continue;
    }
    const freeVehicles = (Number(r.free_vehicles) || 0) - (Number(r.unassigned_bookings) || 0);
    if (freeVehicles < estimate.vehicleCount) {
      excluded.noFreeVehicle += 1;
      continue;
    }
    const route = estimateRoad(base, estimate.pickup);
    candidates.push({
      id: r.id,
      name: r.name,
      rating: Number(r.rating),
      ratingCount: Number(r.rating_count),
      baseArea: r.base_area,
      distanceKm: route.distanceKm,
      etaMin: route.durationMin + 10, // 10 min to load up and leave
      price: roundTo(midPrice * Number(r.price_factor), 100),
      freeVehicles,
      verified: true,
    });
  }

  if (candidates.length > 0) {
    const ratingScore = normalise(candidates.map((c) => c.rating), true);
    const distanceScore = normalise(candidates.map((c) => c.distanceKm), false);
    const priceScore = normalise(candidates.map((c) => c.price), false);
    candidates.forEach((c, i) => {
      c.score = Math.round(100 * (WEIGHTS.rating * ratingScore[i] + WEIGHTS.distance * distanceScore[i] + WEIGHTS.price * priceScore[i]));
    });
    const best = [...candidates].sort(SORTERS.best)[0];
    candidates.forEach((c) => { c.bestMatch = c.id === best.id; });
  }

  candidates.sort(SORTERS[sort] || SORTERS.best);
  return { agencies: candidates, excluded };
}

module.exports = { recommendAgencies, normalise, SERVICE_RADIUS_KM, WEIGHTS, SORT_OPTIONS: Object.keys(SORTERS) };
