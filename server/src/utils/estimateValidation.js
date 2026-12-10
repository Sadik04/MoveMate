// Validates the move-details form (screen C4) for POST /api/estimates.
const { areaById, homeById, itemById } = require('../data/catalog');

const MAX_FLOOR = 30;
const MAX_ITEM_QTY = 10;

function toFloor(value) {
  const n = Number(value ?? 0);
  return Number.isInteger(n) && n >= 0 && n <= MAX_FLOOR ? n : null;
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function validateEstimate(body = {}) {
  const errors = {};

  const pickupArea = areaById.get(body.pickupArea);
  const dropoffArea = areaById.get(body.dropoffArea);
  if (!pickupArea) errors.pickupArea = 'Choose the pickup area.';
  if (!dropoffArea) errors.dropoffArea = 'Choose the drop-off area.';

  if (!homeById.has(body.homeType)) errors.homeType = 'Choose your home size.';

  const pickupFloor = toFloor(body.pickupFloor);
  const dropoffFloor = toFloor(body.dropoffFloor);
  if (pickupFloor === null) errors.pickupFloor = `Floor must be a whole number from 0 to ${MAX_FLOOR}.`;
  if (dropoffFloor === null) errors.dropoffFloor = `Floor must be a whole number from 0 to ${MAX_FLOOR}.`;

  const heavyItems = {};
  if (body.heavyItems !== undefined && (typeof body.heavyItems !== 'object' || Array.isArray(body.heavyItems) || body.heavyItems === null)) {
    errors.heavyItems = 'Heavy items must be an object like { "fridge": 1 }.';
  } else {
    for (const [id, qty] of Object.entries(body.heavyItems || {})) {
      const n = Number(qty);
      if (!itemById.has(id)) errors.heavyItems = `Unknown heavy item: ${id}.`;
      else if (!Number.isInteger(n) || n < 0 || n > MAX_ITEM_QTY) errors.heavyItems = `Quantity of ${id} must be 0-${MAX_ITEM_QTY}.`;
      else if (n > 0) heavyItems[id] = n;
    }
  }

  const pickupAddress = text(body.pickupAddress, 200);
  const dropoffAddress = text(body.dropoffAddress, 200);

  return {
    errors,
    data: {
      pickupArea,
      dropoffArea,
      pickupAddress: pickupAddress || (pickupArea ? pickupArea.name : ''),
      dropoffAddress: dropoffAddress || (dropoffArea ? dropoffArea.name : ''),
      homeType: body.homeType,
      pickup: { floor: pickupFloor, hasLift: Boolean(body.pickupHasLift) },
      dropoff: { floor: dropoffFloor, hasLift: Boolean(body.dropoffHasLift) },
      heavyItems,
    },
  };
}

/** Move date must be YYYY-MM-DD, from today (Dhaka time) up to 180 days ahead. */
function validateMoveDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Choose a move date (YYYY-MM-DD).';
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return 'That date does not exist.';
  const today = new Date(`${todayInDhaka()}T00:00:00Z`);
  const days = (date - today) / 86400000;
  if (days < 0) return 'The move date cannot be in the past.';
  if (days > 180) return 'Moves can be planned up to 180 days ahead.';
  return null;
}

function todayInDhaka() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = { validateEstimate, validateMoveDate, todayInDhaka, UUID_RE };
