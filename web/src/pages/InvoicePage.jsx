import { useEffect, useState } from 'react';
import { downloadFile, getInvoice, postReview } from '../api.js';
import { prettyDate, taka } from '../format.js';
import Stars from '../components/Stars.jsx';

const METHOD = { bkash: 'bKash', nagad: 'Nagad', card: 'Card', cash_on_delivery: 'Cash on delivery' };

// Screen C10 - Invoice & rating: auto-generated invoice (PB-13), PDF download, 1–5 star review (PB-14).
export default function InvoicePage({ token, role, bookingId, onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [thanks, setThanks] = useState(null);

  useEffect(() => {
    getInvoice(bookingId, token).then(setData).catch((err) => setError(err.message));
  }, [bookingId, token]);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const r = await postReview(bookingId, { rating: stars, comment }, token);
      setThanks(r.agency);
      setData((d) => ({ ...d, review: r.review, canReview: false }));
    } catch (err) {
      setError(err.fields?.rating || err.fields?.comment || err.message);
    } finally {
      setSaving(false);
    }
  }

  const back = (
    <button type="button" className="btn btn-secondary" onClick={() => onNavigate(role === 'customer' ? 'bookings' : 'home')}>Back</button>
  );
  if (!data) {
    return (
      <>
        <div className="page-head row-between"><h1>Invoice</h1>{back}</div>
        {error ? <div className="alert">{error}</div> : <p className="muted">Loading invoice…</p>}
      </>
    );
  }
  const inv = data.invoice;

  return (
    <>
      <div className="page-head row-between">
        <div>
          <h1>Invoice {inv.invoiceNo}</h1>
          <p className="muted">Screen C10 · {inv.bookingNo} · issued {prettyDate(inv.issuedAt.slice(0, 10))}</p>
        </div>
        <div className="actions">
          {back}
          <button type="button" className="btn btn-primary"
            onClick={() => downloadFile(`/api/bookings/${bookingId}/invoice.pdf?download=1`, token, `MoveMate-${inv.invoiceNo}.pdf`).catch((err) => setError(err.message))}>
            Download PDF
          </button>
        </div>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}

      <div className="invoice-grid">
        <section className="card invoice">
          <div className="inv-parties">
            <div><span className="eyebrow">Billed to</span><strong>{inv.customer.name}</strong><small>{inv.customer.phone}</small></div>
            <div><span className="eyebrow">Mover</span><strong>{inv.agency.name}</strong><small>{inv.agency.phone}{inv.agency.verified ? ' · verified' : ''}</small></div>
          </div>
          <div className="inv-move">
            <div><span>Move</span><strong>{prettyDate(inv.moveDate)} at {inv.moveTime}</strong></div>
            <div><span>Route</span><strong>{inv.pickup} → {inv.dropoff}</strong></div>
            <div><span>Load</span><strong>{inv.homeType} · {inv.loadM3} m³ · {inv.crewSize} packers{inv.truck ? ` · ${inv.truck}` : ''}</strong></div>
          </div>
          <table className="table inv-items">
            <thead><tr><th>Description</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {inv.lineItems.map((l) => (
                <tr key={l.label}><td>{l.label}</td><td className="num">{l.amount < 0 ? `− ${taka(-l.amount)}` : taka(l.amount)}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="inv-totals">
            <div><span>Total</span><strong>{taka(inv.total)}</strong></div>
            <div className="paid"><span>Advance paid{inv.payment ? ` (${METHOD[inv.payment.method]}${inv.payment.cardLast4 ? ` ····${inv.payment.cardLast4}` : ''})` : ''}</span><strong>− {taka(inv.advancePaid)}</strong></div>
            <div className={`balance${inv.balanceDue > 0 ? ' due' : ''}`}><span>Balance due</span><strong>{taka(inv.balanceDue)}</strong></div>
          </div>
          {inv.balanceDue > 0 && <p className="muted small">The balance is paid to the mover on delivery.</p>}
        </section>

        <aside className="card review-card">
          <h3>Rate {inv.agency.name}</h3>
          {data.review ? (
            <>
              <Stars value={data.review.rating} />
              {data.review.comment && <p className="review-text">“{data.review.comment}”</p>}
              <p className="ok-note">{thanks ? `Thank you! ${inv.agency.name} now has ★ ${thanks.rating.toFixed(2)} from ${thanks.ratingCount} reviews.` : 'You reviewed this move.'}</p>
            </>
          ) : data.canReview ? (
            <form onSubmit={submit}>
              <p className="muted small">Your rating helps other customers choose wisely. One review per move.</p>
              <Stars value={stars} onChange={setStars} label="Your rating" />
              <label className="field">
                <span>Comment (optional)</span>
                <textarea rows="4" maxLength="500" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="How did the move go?" />
                <small className="muted">{comment.length}/500</small>
              </label>
              <button type="submit" className="btn btn-primary" disabled={!stars || saving}>{saving ? 'Sending…' : 'Submit review'}</button>
            </form>
          ) : (
            <p className="muted">The customer can rate the mover after the move.</p>
          )}
        </aside>
      </div>
    </>
  );
}
