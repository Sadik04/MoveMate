// Estimation rules (PB-02 pricing, PB-03 vehicle & crew).
// Pure functions: the same inputs always give the same result.

const { HOME_TYPES, HEAVY_ITEMS, VEHICLES, homeById, itemById } = require('../data/catalog');

const RATES = {
  perM3: 120,             // handling cost per cubic metre of load
  perCrew: 600,           // per packer for the job
  stairsPerFloor: 300,    // per floor carried by stairs (no lift), each end
  liftPerFloor: 50,       // small fee per floor when a lift is available
  minWidth: 0.92,         // price range: subtotal x 0.92 ...
  maxWidth: 1.12,         //               ... subtotal x 1.12
  maxCrew: 6,
};

const roundTo = (n, step) => Math.round(n / step) * step;

/** Total load in m3 = typical load of the home + volume of the heavy items. */
function calculateLoad(homeType, heavyItems = {}) {
  const home = homeById.get(homeType);
  let heavyVolume = 0;
  let heavyCount = 0;
  for (const [id, qty] of Object.entries(heavyItems)) {
    const item = itemById.get(id);
    if (!item || !qty) continue;
    heavyVolume += item.volumeM3 * qty;
    heavyCount += qty;
  }
  return {
    baseLoadM3: home.baseLoadM3,
    heavyVolumeM3: Math.round(heavyVolume * 10) / 10,
    heavyCount,
    totalLoadM3: Math.round((home.baseLoadM3 + heavyVolume) * 10) / 10,
  };
}

/** PB-03: smallest vehicle that fits the load; several large trucks for very big loads. */
function recommendVehicle(totalLoadM3) {
  const fit = VEHICLES.find((v) => v.capacityM3 >= totalLoadM3);
  if (fit) return { ...fit, count: 1 };
  const largest = VEHICLES[VEHICLES.length - 1];
  return { ...largest, count: Math.ceil(totalLoadM3 / largest.capacityM3) };
}

/** PB-03: crew from home size, heavy items and stairs. Returns size + the reasons. */
function recommendCrew(homeType, heavyCount, pickup, dropoff) {
  const home = homeById.get(homeType);
  const reasons = [`${home.label} needs ${home.baseCrew} packers`];
  let size = home.baseCrew;

  const extraForHeavy = Math.floor(heavyCount / 3);
  if (extraForHeavy > 0) {
    size += extraForHeavy;
    reasons.push(`${heavyCount} heavy items → +${extraForHeavy}`);
  }
  const stairs = (!pickup.hasLift && pickup.floor >= 3) || (!dropoff.hasLift && dropoff.floor >= 3);
  if (stairs) {
    size += 1;
    reasons.push('3rd floor or higher without a lift → +1');
  }
  if (size > RATES.maxCrew) {
    size = RATES.maxCrew;
    reasons.push(`capped at ${RATES.maxCrew}`);
  }
  return { size, reasons };
}

function floorCharge(floor, hasLift) {
  if (!floor) return 0;
  return floor * (hasLift ? RATES.liftPerFloor : RATES.stairsPerFloor);
}

/**
 * PB-02: price = base fare + distance + load + crew + heavy-item handling + floor surcharge.
 * input: { homeType, heavyItems: {id: qty}, distanceKm, pickup: {floor, hasLift}, dropoff: {floor, hasLift} }
 */
function buildEstimate(input) {
  const load = calculateLoad(input.homeType, input.heavyItems);
  const vehicle = recommendVehicle(load.totalLoadM3);
  const crew = recommendCrew(input.homeType, load.heavyCount, input.pickup, input.dropoff);

  let handling = 0;
  for (const [id, qty] of Object.entries(input.heavyItems || {})) {
    const item = itemById.get(id);
    if (item && qty) handling += item.handlingFee * qty;
  }

  const distanceKm = Math.round(input.distanceKm * 10) / 10;
  const lines = [
    { key: 'base', label: `Base fare (${vehicle.count} × ${vehicle.label})`, amount: vehicle.baseFare * vehicle.count },
    { key: 'distance', label: `Distance (${distanceKm} km × ৳${vehicle.perKm}${vehicle.count > 1 ? ` × ${vehicle.count}` : ''})`, amount: Math.round(distanceKm * vehicle.perKm * vehicle.count) },
    { key: 'load', label: `Load (${load.totalLoadM3} m³ × ৳${RATES.perM3})`, amount: Math.round(load.totalLoadM3 * RATES.perM3) },
    { key: 'crew', label: `Crew (${crew.size} × ৳${RATES.perCrew})`, amount: crew.size * RATES.perCrew },
    { key: 'heavy', label: `Heavy-item handling (${load.heavyCount} items)`, amount: handling },
    {
      key: 'floors',
      label: 'Floor surcharge (pickup + drop-off)',
      amount: floorCharge(input.pickup.floor, input.pickup.hasLift) + floorCharge(input.dropoff.floor, input.dropoff.hasLift),
    },
  ];
  const subtotal = lines.reduce((sum, l) => sum + l.amount, 0);

  const reason = [
    `${load.totalLoadM3} m³ load → ${vehicle.count > 1 ? `${vehicle.count} × ` : ''}${vehicle.label}`,
    ...crew.reasons,
  ];

  return {
    load,
    vehicle: { type: vehicle.type, label: vehicle.label, count: vehicle.count, capacityM3: vehicle.capacityM3 },
    crew: { size: crew.size },
    reason,
    breakdown: lines,
    subtotal,
    price: {
      currency: 'BDT',
      min: roundTo(subtotal * RATES.minWidth, 100),
      max: roundTo(subtotal * RATES.maxWidth, 100),
    },
  };
}

module.exports = { RATES, calculateLoad, recommendVehicle, recommendCrew, buildEstimate, HOME_TYPES, HEAVY_ITEMS, VEHICLES };
