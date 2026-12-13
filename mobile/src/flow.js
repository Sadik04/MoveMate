// Shared state of the estimate flow (C4 -> C5 -> C6). Kept in App so it
// survives the login screen when a guest taps "Select" on a mover.

export const taka = (n) => `৳${Number(n).toLocaleString('en-US')}`;

/** Today's date in Dhaka (YYYY-MM-DD), shifted by some days. */
export function dhakaDate(addDays = 0) {
  const now = new Date(Date.now() + 6 * 3600 * 1000); // UTC+6, no daylight saving in Bangladesh
  now.setUTCDate(now.getUTCDate() + addDays);
  return now.toISOString().slice(0, 10);
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function prettyDate(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export const newFlow = () => ({
  details: {
    pickupArea: '', pickupAddress: '', pickupFloor: 0, pickupHasLift: false,
    dropoffArea: '', dropoffAddress: '', dropoffFloor: 0, dropoffHasLift: false,
    homeType: '', heavyItems: {},
  },
  estimate: null,
  moveDate: dhakaDate(1),
  sort: 'best',
  selected: null,
  booking: null,
});

export const STAGE = {
  awaiting_payment: ['Awaiting payment', '#B45309', '#FEF3C7'],
  awaiting_agency: ['Confirmed · waiting for agency', '#1E3A8A', '#E8EFFF'],
  accepted: ['Accepted by agency', '#166534', '#DCFCE7'],
  declined: ['Declined by agency', '#991B1B', '#FEE2E2'],
  cancelled: ['Cancelled', '#991B1B', '#FEE2E2'],
  dispatched: ['Truck dispatched', '#1E3A8A', '#E8EFFF'],
  arrived_at_pickup: ['Truck at pickup', '#1E3A8A', '#E8EFFF'],
  in_transit: ['In transit', '#1E3A8A', '#E8EFFF'],
  completed: ['Completed', '#166534', '#DCFCE7'],
};
export const ETA_SOURCE = { google: 'live traffic · Google Maps', estimated: 'estimated', arrived: 'arrived' };
export const PAYMENT_LABEL = { bkash: 'bKash', nagad: 'Nagad', card: 'Card', cash_on_delivery: 'Cash on delivery' };
