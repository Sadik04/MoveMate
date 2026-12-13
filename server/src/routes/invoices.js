// Sprint 6: digital invoice + PDF (PB-13) and rate & review the agency (PB-14).
const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
const { findBooking, notify, agencyStaffIds, afterCommit } = require('../services/bookings');
const { renderInvoicePdf } = require('../services/invoicePdf');
const { signDownloadToken, verifyDownloadToken } = require('../utils/tokens');
const events = require('../services/events');
const { UUID_RE } = require('../utils/estimateValidation');

const router = express.Router();

/** Who may see a booking's invoice: its customer, that agency's staff, the driver, or admin. */
async function canSee(user, booking) {
  if (user.role === 'admin') return true;
  if (user.role === 'customer') return booking.customer.id === user.id;
  if (user.role === 'driver') return booking.assignment?.driver?.id === user.id;
  if (user.role === 'agency_staff') return (await agencyStaffIds(db, booking.agency.id)).includes(user.id);
  return false;
}

async function loadInvoice(bookingId) {
  const booking = await findBooking('b.id = $1', [bookingId]);
  if (!booking) return { booking: null, invoice: null };
  const { rows } = await db.query(
    `SELECT i.invoice_no, i.line_items, i.total, i.advance_paid, i.balance_due, i.issued_at,
            a.verification_status, u.email
       FROM invoices i JOIN bookings b ON b.id = i.booking_id
       JOIN agencies a ON a.id = b.agency_id JOIN users u ON u.id = b.customer_id
      WHERE i.booking_id = $1`,
    [bookingId],
  );
  const r = rows[0];
  if (!r) return { booking, invoice: null };
  const items = typeof r.line_items === 'string' ? JSON.parse(r.line_items) : r.line_items;
  return {
    booking,
    invoice: {
      invoiceNo: r.invoice_no,
      issuedAt: r.issued_at,
      bookingId: booking.id,
      bookingNo: booking.bookingNo,
      moveDate: booking.moveDate,
      moveTime: booking.moveTime,
      completedAt: booking.completedAt,
      customer: { name: booking.customer.name, phone: booking.customer.phone, email: r.email },
      agency: { id: booking.agency.id, name: booking.agency.name, phone: booking.agency.phone, verified: r.verification_status === 'verified' },
      pickup: booking.pickup.address,
      dropoff: booking.dropoff.address,
      homeType: booking.homeType,
      loadM3: booking.loadM3,
      crewSize: booking.crewSize,
      truck: booking.assignment?.vehicle.plateNo || null,
      driver: booking.assignment?.driver?.name || null,
      lineItems: items.map((l) => ({ label: l.label, amount: Number(l.amount) })),
      total: Number(r.total),
      advancePaid: Number(r.advance_paid),
      balanceDue: Number(r.balance_due),
      payment: booking.payment?.status === 'paid'
        ? { method: booking.payment.method, transactionId: booking.payment.transactionId, cardLast4: booking.payment.cardLast4, paidAt: booking.payment.paidAt }
        : null,
    },
  };
}

async function guard(req, res) {
  if (!UUID_RE.test(req.params.id)) { res.status(404).json({ error: 'Not Found', message: 'Booking not found.' }); return null; }
  const found = await loadInvoice(req.params.id);
  if (!found.booking || !(await canSee(req.user, found.booking))) {
    res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });
    return null;
  }
  if (!found.invoice) {
    res.status(409).json({ error: 'Conflict', message: 'The invoice is created when the driver marks the move as Completed.' });
    return null;
  }
  return found;
}

/** GET /api/bookings/:id/invoice  (C10) */
router.get('/bookings/:id/invoice', authenticate, async (req, res) => {
  const found = await guard(req, res);
  if (!found) return undefined;
  return res.json({ invoice: found.invoice, review: found.booking.review, canReview: found.booking.canReview && req.user.role === 'customer' });
});

/** POST /api/bookings/:id/invoice/link → { url } valid 5 minutes (for phones: opens the PDF in the browser) */
router.post('/bookings/:id/invoice/link', authenticate, async (req, res) => {
  const found = await guard(req, res);
  if (!found) return undefined;
  const token = signDownloadToken(req.user.id, found.booking.id);
  return res.json({ url: `/api/bookings/${found.booking.id}/invoice.pdf?dl=${encodeURIComponent(token)}`, expiresInSeconds: 300 });
});

/** GET /api/bookings/:id/invoice.pdf  - login header, or ?dl=<link token> */
router.get('/bookings/:id/invoice.pdf', async (req, res, next) => {
  if (!req.query.dl) return authenticate(req, res, next);
  try {
    const p = verifyDownloadToken(String(req.query.dl));
    if (p.bid !== req.params.id) throw new Error('wrong booking');
    const { rows } = await db.query('SELECT id, full_name, email, phone, role, is_active FROM users WHERE id = $1', [p.sub]);
    if (!rows[0]?.is_active) throw new Error('inactive');
    req.user = rows[0];
    return next();
  } catch {
    return res.status(401).json({ error: 'Unauthorized', message: 'This download link has expired. Open the invoice again.' });
  }
}, async (req, res) => {
  const found = await guard(req, res);
  if (!found) return undefined;
  const pdf = renderInvoicePdf(found.invoice);
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `${req.query.download ? 'attachment' : 'inline'}; filename="MoveMate-${found.invoice.invoiceNo}.pdf"`,
    'Content-Length': pdf.length,
    'Cache-Control': 'private, no-store',
  });
  return res.end(pdf);
});

/** POST /api/bookings/:id/review  Body: { rating 1–5, comment? }  (PB-14) */
router.post('/bookings/:id/review', authenticate, authorize('customer'), async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });
  const booking = await findBooking('b.id = $1 AND b.customer_id = $2', [req.params.id, req.user.id]);
  if (!booking) return res.status(404).json({ error: 'Not Found', message: 'Booking not found.' });

  const rating = Number(req.body?.rating);
  const comment = String(req.body?.comment ?? '').trim();
  const fields = {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fields.rating = 'Choose 1 to 5 stars.';
  if (comment.length > 500) fields.comment = 'Keep the comment under 500 characters.';
  if (Object.keys(fields).length) return res.status(400).json({ error: 'Validation failed', message: 'Please check the rating.', fields });
  if (booking.status !== 'completed') {
    return res.status(409).json({ error: 'Conflict', message: 'You can rate the mover after the move is completed.' });
  }
  if (booking.review) return res.status(409).json({ error: 'Conflict', message: 'You have already reviewed this move.' });

  const staff = await agencyStaffIds(db, booking.agency.id);
  let agency;
  try {
    agency = await db.withTransaction(async (client) => {
      await client.query(
        'INSERT INTO reviews (booking_id, customer_id, agency_id, rating, comment) VALUES ($1, $2, $3, $4, $5)',
        [booking.id, req.user.id, booking.agency.id, rating, comment || null],
      );
      // The average updates at once: new average = (old average × count + stars) ÷ (count + 1).
      const { rows } = await client.query(
        `UPDATE agencies
            SET rating = round((rating * rating_count + $2::numeric) / (rating_count + 1), 2),
                rating_count = rating_count + 1
          WHERE id = $1
        RETURNING rating, rating_count`,
        [booking.agency.id, rating],
      );
      await notify(client, staff, `New ${rating}-star review`, `${booking.bookingNo}: ${'★'.repeat(rating)}${comment ? ` "${comment.slice(0, 120)}"` : ''}`, booking.id);
      afterCommit(client, () => events.publish([...staff, req.user.id], 'booking', { bookingId: booking.id, status: 'reviewed' }));
      return { rating: Number(rows[0].rating), ratingCount: rows[0].rating_count };
    });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Conflict', message: 'You have already reviewed this move.' });
    throw err;
  }
  return res.status(201).json({ review: { rating, comment: comment || null }, agency });
});

/** GET /api/agencies/:id/reviews  - public, so customers can choose wisely */
router.get('/agencies/:id/reviews', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Not Found', message: 'Agency not found.' });
  const [agency, reviews] = await Promise.all([
    db.query("SELECT id, name, rating, rating_count FROM agencies WHERE id = $1 AND verification_status = 'verified'", [req.params.id]),
    db.query(
      `SELECT r.rating, r.comment, r.created_at, u.full_name
         FROM reviews r JOIN users u ON u.id = r.customer_id
        WHERE r.agency_id = $1 ORDER BY r.created_at DESC LIMIT 20`,
      [req.params.id],
    ),
  ]);
  if (!agency.rows[0]) return res.status(404).json({ error: 'Not Found', message: 'Agency not found.' });
  const a = agency.rows[0];
  return res.json({
    agency: { id: a.id, name: a.name, rating: Number(a.rating), ratingCount: a.rating_count },
    reviews: reviews.rows.map((r) => ({
      rating: r.rating, comment: r.comment, createdAt: r.created_at,
      author: `${r.full_name.split(' ')[0]} ${r.full_name.split(' ').slice(1).map((n) => `${n[0]}.`).join(' ')}`.trim(),
    })),
  });
});

module.exports = router;
