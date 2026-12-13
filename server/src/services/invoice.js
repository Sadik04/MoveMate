// Sprint 5 (PB-10): the invoice is created automatically when the driver taps "Completed".
// The invoice screen and PDF download are PB-13 (Sprint 6).
/** Creates the invoice for a completed booking (once). Returns { invoiceNo, total, advancePaid, balanceDue, lineItems }. */
async function createInvoice(client, bookingId) {
  const { rows } = await client.query(
    `SELECT b.booking_no, b.total_price, e.breakdown,
            COALESCE((SELECT sum(amount) FROM payments p WHERE p.booking_id = b.id AND p.status = 'paid'), 0) AS paid
       FROM bookings b LEFT JOIN estimates e ON e.id = b.estimate_id
      WHERE b.id = $1`,
    [bookingId],
  );
  const row = rows[0];
  const total = Number(row.total_price);
  const breakdown = (typeof row.breakdown === 'string' ? JSON.parse(row.breakdown) : row.breakdown) || [];
  const lineItems = breakdown.filter((l) => Number(l.amount) > 0).map((l) => ({ label: l.label, amount: Math.round(Number(l.amount)) }));
  const listed = lineItems.reduce((sum, l) => sum + l.amount, 0);
  // The agreed price is the estimate's mid-range × the agency's own rate, so show the difference openly.
  if (Math.round(total - listed) !== 0) {
    lineItems.push({ label: total > listed ? 'Agency rate & range adjustment' : 'Agency discount', amount: Math.round(total - listed) });
  }
  const advancePaid = Math.min(total, Number(row.paid));
  const invoice = {
    invoiceNo: `INV-${row.booking_no}`,
    total,
    advancePaid,
    balanceDue: Math.max(0, Math.round((total - advancePaid) * 100) / 100),
    lineItems,
  };
  await client.query(
    `INSERT INTO invoices (booking_id, invoice_no, line_items, total, advance_paid, balance_due)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (booking_id) DO NOTHING`,
    [bookingId, invoice.invoiceNo, JSON.stringify(lineItems), total, advancePaid, invoice.balanceDue],
  );
  return invoice;
}

module.exports = { createInvoice };
