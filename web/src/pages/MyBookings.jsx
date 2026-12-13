import { useCallback, useState } from 'react';
import { getMyBookings, getNotifications, readAllNotifications } from '../api.js';
import { taka, prettyDate, PAYMENT_LABEL, timeAgo } from '../format.js';
import StageBadge from '../components/booking/StageBadge.jsx';
import PaymentPanel from '../components/booking/PaymentPanel.jsx';
import TransitStepper from '../components/live/TransitStepper.jsx';
import { useLiveRefresh } from '../components/live/LiveContext.jsx';

// "My Bookings" (PB-05) with live updates from the agency and driver (PB-07, PB-10, PB-12).
export default function MyBookings({ token, onStartEstimate, onNavigate }) {
  const [bookings, setBookings] = useState(null);
  const [notes, setNotes] = useState({ unread: 0, notifications: [] });
  const [paying, setPaying] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [b, n] = await Promise.all([getMyBookings(token), getNotifications(token)]);
      setBookings(b.bookings);
      setNotes(n);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [token]);

  useLiveRefresh(load, { types: ['notification', 'booking', 'read'] });

  if (paying) {
    return (
      <PaymentPanel booking={paying} token={token} onLater={() => setPaying(null)}
        onPaid={() => { setPaying(null); load(); }} />
    );
  }

  return (
    <>
      <div className="page-head row-between">
        <div>
          <h1>My bookings</h1>
          <p className="muted">Updates from the mover appear here automatically.</p>
        </div>
        <button type="button" className="btn btn-orange" onClick={onStartEstimate}>New estimate</button>
      </div>
      {error && <div className="alert">{error}</div>}

      {notes.notifications.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h3>Updates {notes.unread > 0 && <span className="count-pill">{notes.unread} new</span>}</h3>
            {notes.unread > 0 && (
              <button type="button" className="link-btn" onClick={async () => { await readAllNotifications(token); load(); }}>Mark all as read</button>
            )}
          </div>
          <ul className="updates">
            {notes.notifications.slice(0, 5).map((n) => (
              <li key={n.id} className={n.isRead ? '' : 'unread'}>
                <strong>{n.title}</strong>
                <span>{n.message}</span>
                <small>{timeAgo(n.createdAt)}</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      {bookings && bookings.length === 0 && (
        <section className="card empty">
          <strong>No bookings yet.</strong>
          <p className="muted">Get an instant estimate and choose a mover to book your first move.</p>
        </section>
      )}

      <div className="booking-list">
        {(bookings || []).map((b) => (
          <article key={b.id} className="card booking">
            <div className="booking-top">
              <div>
                <h3>{b.bookingNo} · {b.agency.name}</h3>
                <p className="muted">{prettyDate(b.moveDate)} at {b.moveTime} · {b.pickup.areaName} → {b.dropoff.areaName}</p>
              </div>
              <StageBadge stage={b.stage} />
            </div>
            <div className="booking-facts">
              <div><span>Vehicle</span><strong>{b.vehicle ? `${b.vehicle.count > 1 ? `${b.vehicle.count} × ` : ''}${b.vehicle.label}` : '—'}</strong></div>
              <div><span>Crew</span><strong>{b.crewSize} packers</strong></div>
              <div><span>Total</span><strong>{taka(b.totalPrice)}</strong></div>
              <div>
                <span>Payment</span>
                <strong>
                  {!b.payment && 'Not paid'}
                  {b.payment?.status === 'paid' && `${taka(b.payment.amount)} paid · ${PAYMENT_LABEL[b.payment.method]}`}
                  {b.payment?.status === 'failed' && 'Last attempt failed'}
                  {b.payment?.status === 'refunded' && `${taka(b.payment.amount)} refunded`}
                  {b.payment?.status === 'pending' && b.payment.method === 'cash_on_delivery' && 'Cash on delivery'}
                </strong>
              </div>
            </div>
            {b.stage === 'declined' && <div className="alert">Declined: {b.rejectReason}</div>}
            {b.stage === 'accepted' && !b.assignment && <p className="ok-note">The mover accepted. A truck and driver will be assigned before moving day.</p>}
            {b.assignment && (
              <div className="assigned">
                <strong>Truck {b.assignment.vehicle.plateNo}</strong> ({b.assignment.vehicle.label})
                {b.assignment.driver && <> · Driver <strong>{b.assignment.driver.name}</strong> · {b.assignment.driver.phone}</>}
              </div>
            )}
            {b.transit && <TransitStepper status={b.status} />}
            {b.trackingActive && (
              <button type="button" className="btn btn-primary fit" onClick={() => onNavigate('track', { bookingId: b.id })}>Track live</button>
            )}
            {b.invoice && (
              <div className="invoice-row">
                <p className="ok-note">
                  Invoice {b.invoice.invoiceNo}: total {taka(b.invoice.total)} · paid {taka(b.invoice.advancePaid)} · balance {taka(b.invoice.balanceDue)}
                  {b.review && <> · you rated ★ {b.review.rating}</>}
                </p>
                <button type="button" className={`btn ${b.canReview ? 'btn-primary' : 'btn-secondary'}`} onClick={() => onNavigate('invoice', { bookingId: b.id })}>
                  {b.canReview ? 'Invoice & rate the mover' : 'View invoice'}
                </button>
              </div>
            )}
            {b.stage === 'awaiting_payment' && (
              <button type="button" className="btn btn-primary" onClick={() => setPaying(b)}>
                Pay {taka(b.advanceAmount)} advance to confirm
              </button>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
