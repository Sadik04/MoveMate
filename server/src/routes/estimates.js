// Sprint 2 routes: catalog, guest instant estimate (PB-02, PB-03) and agency matching (PB-04).
const express = require('express');
const db = require('../db');
const { optionalAuthenticate } = require('../middleware/auth');
const { rateLimit } = require('../middleware/rateLimit');
const { AREAS, HOME_TYPES, HEAVY_ITEMS, areaById, homeById, itemById } = require('../data/catalog');
const { buildEstimate } = require('../services/pricing');
const { getRoute } = require('../services/distance');
const { recommendAgencies, SORT_OPTIONS } = require('../services/matching');
const { validateEstimate, validateMoveDate, UUID_RE } = require('../utils/estimateValidation');
const { hasErrors } = require('../utils/validation');

const router = express.Router();
const estimateLimiter = rateLimit({ max: Number(process.env.ESTIMATE_RATE_LIMIT) || 60 });

/** GET /api/catalog - areas, home sizes and heavy items for the move-details form */
router.get('/catalog', (req, res) => {
  res.json({
    areas: AREAS.map(({ id, name }) => ({ id, name })),
    homeTypes: HOME_TYPES.map(({ id, label, baseLoadM3 }) => ({ id, label, baseLoadM3 })),
    heavyItems: HEAVY_ITEMS.map(({ id, label, volumeM3 }) => ({ id, label, volumeM3 })),
  });
});

/** Turns a saved estimates row into the API response. */
function toResponse(row, extra = {}) {
  const heavyItems = {};
  for (const id of row.heavy_items || []) heavyItems[id] = (heavyItems[id] || 0) + 1;
  const pickupArea = areaById.get(row.pickup_area);
  const dropoffArea = areaById.get(row.dropoff_area);

  return {
    id: row.id,
    createdAt: row.created_at,
    pickup: {
      area: row.pickup_area, areaName: pickupArea?.name, address: row.pickup_address,
      floor: row.pickup_floor, hasLift: row.pickup_has_lift,
    },
    dropoff: {
      area: row.dropoff_area, areaName: dropoffArea?.name, address: row.dropoff_address,
      floor: row.dropoff_floor, hasLift: row.dropoff_has_lift,
    },
    homeType: { id: row.home_type, label: homeById.get(row.home_type)?.label },
    heavyItems: Object.entries(heavyItems).map(([id, qty]) => ({ id, label: itemById.get(id)?.label || id, qty })),
    route: { distanceKm: Number(row.distance_km), durationMin: row.duration_min, source: row.distance_source },
    loadM3: Number(row.load_m3),
    vehicle: { type: row.vehicle_type, count: row.vehicle_count, label: extra.vehicleLabel },
    crew: { size: row.crew_size },
    reason: row.reason,
    price: { currency: 'BDT', min: Number(row.price_min), max: Number(row.price_max) },
    breakdown: typeof row.breakdown === 'string' ? JSON.parse(row.breakdown) : row.breakdown,
    ...('computedInMs' in extra ? { computedInMs: extra.computedInMs } : {}),
  };
}

const VEHICLE_LABELS = Object.fromEntries(require('../data/catalog').VEHICLES.map((v) => [v.type, v.label]));

/**
 * POST /api/estimates  (no login needed)
 * Body: { pickupArea, pickupAddress?, pickupFloor, pickupHasLift, dropoffArea, dropoffAddress?,
 *         dropoffFloor, dropoffHasLift, homeType, heavyItems: { fridge: 1, sofa: 2 } }
 */
router.post('/estimates', estimateLimiter, optionalAuthenticate, async (req, res) => {
  const started = Date.now();
  const { errors, data } = validateEstimate(req.body);
  if (hasErrors(errors)) {
    return res.status(400).json({ error: 'Validation failed', message: 'Please fix the highlighted fields.', fields: errors });
  }

  const route = await getRoute(data.pickupArea, data.dropoffArea);
  const est = buildEstimate({
    homeType: data.homeType,
    heavyItems: data.heavyItems,
    distanceKm: route.distanceKm,
    pickup: data.pickup,
    dropoff: data.dropoff,
  });

  const heavyList = Object.entries(data.heavyItems).flatMap(([id, qty]) => Array(qty).fill(id));
  const { rows } = await db.query(
    `INSERT INTO estimates (
       customer_id, pickup_area, pickup_address, dropoff_area, dropoff_address,
       distance_km, duration_min, distance_source, home_type,
       pickup_floor, pickup_has_lift, dropoff_floor, dropoff_has_lift, heavy_items,
       load_m3, vehicle_type, vehicle_count, crew_size, price_min, price_max, breakdown, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
     RETURNING *`,
    [
      req.user ? req.user.id : null,
      data.pickupArea.id, data.pickupAddress, data.dropoffArea.id, data.dropoffAddress,
      route.distanceKm, route.durationMin, route.source, data.homeType,
      data.pickup.floor, data.pickup.hasLift, data.dropoff.floor, data.dropoff.hasLift, heavyList,
      est.load.totalLoadM3, est.vehicle.type, est.vehicle.count, est.crew.size,
      est.price.min, est.price.max, JSON.stringify(est.breakdown), est.reason,
    ],
  );

  return res.status(201).json({
    estimate: toResponse(rows[0], { vehicleLabel: est.vehicle.label, computedInMs: Date.now() - started }),
  });
});

async function loadEstimate(id) {
  if (!UUID_RE.test(id)) return null;
  const { rows } = await db.query('SELECT * FROM estimates WHERE id = $1', [id]);
  return rows[0] || null;
}

/** GET /api/estimates/:id */
router.get('/estimates/:id', async (req, res) => {
  const row = await loadEstimate(req.params.id);
  if (!row) return res.status(404).json({ error: 'Not Found', message: 'Estimate not found.' });
  return res.json({ estimate: toResponse(row, { vehicleLabel: VEHICLE_LABELS[row.vehicle_type] }) });
});

/** GET /api/estimates/:id/agencies?date=YYYY-MM-DD&sort=best|price|rating|distance */
router.get('/estimates/:id/agencies', async (req, res) => {
  const row = await loadEstimate(req.params.id);
  if (!row) return res.status(404).json({ error: 'Not Found', message: 'Estimate not found.' });

  const dateError = validateMoveDate(req.query.date);
  if (dateError) {
    return res.status(400).json({ error: 'Validation failed', message: dateError, fields: { date: dateError } });
  }
  const sort = SORT_OPTIONS.includes(req.query.sort) ? req.query.sort : 'best';
  const pickup = areaById.get(row.pickup_area);

  const result = await recommendAgencies(
    {
      loadM3: Number(row.load_m3),
      vehicleCount: row.vehicle_count,
      priceMin: Number(row.price_min),
      priceMax: Number(row.price_max),
      pickup: { lat: pickup.lat, lng: pickup.lng },
    },
    req.query.date,
    sort,
  );

  return res.json({ estimateId: row.id, moveDate: req.query.date, sort, sortOptions: SORT_OPTIONS, ...result });
});

module.exports = router;
