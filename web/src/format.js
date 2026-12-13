export const taka = (n) => `৳${Number(n).toLocaleString('en-US')}`;

/** Today's date in Dhaka as YYYY-MM-DD, optionally shifted by some days. */
export function dhakaDate(addDays = 0) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + addDays);
  return d.toISOString().slice(0, 10);
}

export const prettyDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// Where a booking is, as shown to people (server field: booking.stage).
export const STAGE = {
  awaiting_payment: ['Awaiting payment', 'warn'],
  awaiting_agency: ['Confirmed · waiting for agency', 'info'],
  accepted: ['Accepted by agency', 'ok'],
  declined: ['Declined by agency', 'denied'],
  cancelled: ['Cancelled', 'denied'],
  // Sprint 5: transit status set by the driver
  dispatched: ['Truck dispatched', 'info'],
  arrived_at_pickup: ['Truck at pickup', 'info'],
  in_transit: ['In transit', 'info'],
  completed: ['Completed', 'ok'],
};

export const ETA_SOURCE = {
  google: 'live traffic · Google Maps',
  estimated: 'estimated (no Google Maps key)',
  arrived: 'arrived',
};

/** Clock time in Dhaka, e.g. "14:35". */
export const dhakaClock = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dhaka' });

export const secondsAgo = (iso) => (iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000)) : null);

export const PAYMENT_LABEL = {
  bkash: 'bKash', nagad: 'Nagad', card: 'Card', cash_on_delivery: 'Cash on delivery',
};

export const timeAgo = (iso) => {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
