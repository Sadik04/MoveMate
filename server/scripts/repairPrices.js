// One-off data repair, safe to run on every deploy (it only touches rows that are broken).
//
// Before the fix in services/distance.js, a move whose pickup and drop-off were in the SAME area
// (e.g. Bashundhara R/A -> Bashundhara R/A) got distance "NaN" from Google, so the estimate, the
// booking price, the cash payment and the invoice were all saved as NaN. A single NaN booking turned
// the agency's whole revenue sum into NaN, which the dashboard showed as ৳0.
//
// This works the prices out again with the minimum trip distance and fixes those rows.
const { buildEstimate } = require('../src/services/pricing');
const { MIN_TRIP_KM } = require('../src/services/distance');
const { createInvoice } = require('../src/services/invoice');
const { ADVANCE_RATE } = require('../src/services/bookings');

const roundTo = (n, step) => Math.round(n / step) * step;
const isNaNText = "'NaN'::numeric";

async function repairPrices(client) {
  const broken = await client.query(
    `SELECT * FROM estimates
      WHERE distance_km = ${isNaNText} OR price_min = ${isNaNText} OR price_max = ${isNaNText}`,
  );
  for (const e of broken.rows) {
    const heavyItems = {};
    for (const id of e.heavy_items || []) heavyItems[id] = (heavyItems[id] || 0) + 1;
    const km = Number.isFinite(Number(e.distance_km)) && Number(e.distance_km) >= MIN_TRIP_KM ? Number(e.distance_km) : MIN_TRIP_KM;
    const est = buildEstimate({
      homeType: e.home_type,
      heavyItems,
      distanceKm: km,
      pickup: { floor: e.pickup_floor, hasLift: e.pickup_has_lift },
      dropoff: { floor: e.dropoff_floor, hasLift: e.dropoff_has_lift },
    });
    await client.query(
      `UPDATE estimates SET distance_km = $2, duration_min = GREATEST(COALESCE(duration_min, 0), 10),
              price_min = $3, price_max = $4, breakdown = $5
        WHERE id = $1`,
      [e.id, km, est.price.min, est.price.max, JSON.stringify(est.breakdown)],
    );
  }

  // Bookings: agreed price = estimate mid-price × the agency's own rate (same rule as matching).
  const bookings = await client.query(
    `SELECT b.id, b.status, e.price_min, e.price_max, a.price_factor
       FROM bookings b JOIN estimates e ON e.id = b.estimate_id JOIN agencies a ON a.id = b.agency_id
      WHERE b.total_price = ${isNaNText} OR b.advance_amount = ${isNaNText}`,
  );
  for (const b of bookings.rows) {
    const total = roundTo(((Number(b.price_min) + Number(b.price_max)) / 2) * Number(b.price_factor), 100);
    if (!Number.isFinite(total)) continue;
    const advance = roundTo(total * ADVANCE_RATE, 10);
    await client.query('UPDATE bookings SET total_price = $2, advance_amount = $3 WHERE id = $1', [b.id, total, advance]);
    // Cash on delivery records the full price; online payments record the advance.
    await client.query(
      `UPDATE payments SET amount = CASE WHEN method = 'cash_on_delivery' THEN $2::numeric ELSE $3::numeric END
        WHERE booking_id = $1 AND amount = ${isNaNText}`,
      [b.id, total, advance],
    );
    if (b.status === 'completed') {
      await client.query('DELETE FROM invoices WHERE booking_id = $1', [b.id]);
      await createInvoice(client, b.id);
    }
  }

  const fixed = broken.rows.length + bookings.rows.length;
  if (fixed) console.log(`Repaired ${broken.rows.length} estimate(s) and ${bookings.rows.length} booking(s) that had no valid price.`);
  return { estimates: broken.rows.length, bookings: bookings.rows.length };
}

module.exports = { repairPrices };
