// Validates the booking form (screen C7).
const { normalizePhone } = require('./validation');
const { validateMoveDate, UUID_RE } = require('./estimateValidation');

const TIME_SLOTS = [];
for (let h = 7; h <= 19; h += 1) {
  TIME_SLOTS.push(`${String(h).padStart(2, '0')}:00`);
  if (h < 19) TIME_SLOTS.push(`${String(h).padStart(2, '0')}:30`);
}

const text = (v) => (typeof v === 'string' ? v.trim() : '');

function validateBooking(body = {}) {
  const fields = {};
  if (!UUID_RE.test(String(body.estimateId || ''))) fields.estimateId = 'Estimate is missing. Please get an estimate first.';
  if (!UUID_RE.test(String(body.agencyId || ''))) fields.agencyId = 'Choose a mover.';

  const dateError = validateMoveDate(body.moveDate);
  if (dateError) fields.moveDate = dateError;
  if (!TIME_SLOTS.includes(body.moveTime)) fields.moveTime = 'Choose a start time between 07:00 and 19:00.';

  const pickupAddress = text(body.pickupAddress);
  const dropoffAddress = text(body.dropoffAddress);
  if (pickupAddress.length < 5 || pickupAddress.length > 200) fields.pickupAddress = 'Enter the full pickup address (house, road, area).';
  if (dropoffAddress.length < 5 || dropoffAddress.length > 200) fields.dropoffAddress = 'Enter the full drop-off address (house, road, area).';

  const contactPhone = normalizePhone(body.contactPhone);
  if (!contactPhone) fields.contactPhone = 'Enter a Bangladeshi mobile number, e.g. 017XXXXXXXX.';

  const notes = text(body.notes).slice(0, 500);

  return {
    fields,
    data: {
      estimateId: body.estimateId, agencyId: body.agencyId, moveDate: body.moveDate, moveTime: body.moveTime,
      pickupAddress, dropoffAddress, contactPhone, notes: notes || null,
    },
  };
}

module.exports = { validateBooking, TIME_SLOTS };
