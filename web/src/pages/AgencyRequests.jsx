import { useCallback, useEffect, useRef, useState } from 'react';
import { acceptRequest, getRequests, rejectRequest } from '../api.js';
import { taka, prettyDate, PAYMENT_LABEL, timeAgo } from '../format.js';
import StageBadge from '../components/booking/StageBadge.jsx';

// Screen A2 - Incoming requests (PB-07). Checks for new requests every 5 seconds.
const TABS = [['new', 'New'], ['accepted', 'Accepted'], ['declined', 'Declined'], ['all', 'All']];

function paymentText(b) {
  if (!b.payment || b.payment.status === 'failed') return ['Not paid yet', 'warn'];
  if (b.payment.status === 'paid') return [`Advance ${taka(b.payment.amount)} paid (${PAYMENT_LABEL[b.payment.method]})`, 'ok'];
  if (b.payment.status === 'refunded') return ['Advance refunded', 'info'];
  return ['Cash on delivery', 'info'];
}

export default function AgencyRequests({ token }) {
  const [view, setView] = useState('new');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [rejecting, setRejecting] = useState(null); // booking id
  const [reason, setReason] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [fresh, setFresh] = useState(new Set());
  const seen = useRef(null);

  const load = useCallback(async () => {
    try {
      const r = await getRequests(view, token);
      // Highlight requests that arrived since the last refresh.
      if (seen.current && view === 'new') {
        const added = r.requests.filter((b) => !seen.current.has(b.id)).map((b) => b.id);
        if (added.length) setFresh((f) => new Set([...f, ...added]));
      }
      seen.current = new Set(r.requests.map((b) => b.id));
      setData(r);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [view, token]);

  useEffect(() => {
    seen.current = null;
    setData(null);
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);

  async function act(fn) {
    try {
      await fn();
      setRejecting(null);
      setReason('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="page-head row-between">
        <div>
          <h1>Booking requests</h1>
          <p className="muted">Screen A2 · <span className="live-dot" /> Live: checks for new requests every 5 seconds</p>
        </div>
      </div>
      {error && <div className="alert">{error}</div>}

      <div className="sort-chips" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={`chip${view === id ? ' chip-on' : ''}`} onClick={() => setView(id)}>
            {label}{data?.counts && ` (${data.counts[id]})`}
          </button>
        ))}
      </div>

      {data && data.requests.length === 0 && (
        <section className="card empty"><strong>No {view === 'all' ? '' : view} requests.</strong><p className="muted">New bookings from customers appear here automatically.</p></section>
      )}

      <div className="booking-list">
        {(data?.requests || []).map((b) => {
          const [payLabel, payTone] = paymentText(b);
          const canAct = b.agencyResponse === 'awaiting' && b.status !== 'cancelled';
          return (
            <article key={b.id} className={`card booking${fresh.has(b.id) ? ' fresh' : ''}`}>
              <div className="booking-top">
                <div>
                  <h3>{b.bookingNo} · {b.customer.name} {fresh.has(b.id) && <span className="badge-best">NEW</span>}</h3>
                  <p className="muted">{prettyDate(b.moveDate)} at {b.moveTime} · received {timeAgo(b.createdAt)}</p>
                </div>
                <StageBadge stage={b.stage} />
              </div>
              <div className="booking-facts">
                <div><span>Pickup</span><strong>{b.pickup.address}</strong></div>
                <div><span>Drop-off</span><strong>{b.dropoff.address}</strong></div>
                <div><span>Load</span><strong>{b.homeType} · {b.loadM3} m³ · {b.vehicle?.label}</strong></div>
                <div><span>Crew · Price</span><strong>{b.crewSize} packers · {taka(b.totalPrice)}</strong></div>
              </div>
              <div className="booking-bottom">
                <span className={`status ${payTone}`}>{payLabel}</span>
                <span className="muted small">Contact {b.customer.phone}{b.notes ? ` · “${b.notes}”` : ''}</span>
              </div>
              {b.stage === 'declined' && <p className="muted small">Declined: {b.rejectReason}</p>}
              {b.assignment && <p className="ok-note">Assigned: {b.assignment.vehicle.plateNo} · {b.assignment.driver?.name}</p>}
              {b.stage === 'accepted' && !b.assignment && <p className="muted small">Next: assign a truck in <strong>Assign</strong>.</p>}

              {canAct && rejecting !== b.id && (
                <div className="actions">
                  <button type="button" className="btn btn-ok" disabled={busyId === b.id}
                    onClick={() => { setBusyId(b.id); act(() => acceptRequest(b.id, token)); }}>Accept</button>
                  <button type="button" className="btn btn-danger-outline" onClick={() => { setRejecting(b.id); setReason(''); }}>Reject</button>
                </div>
              )}
              {canAct && rejecting === b.id && (
                <div className="reject-box">
                  <label className="field">
                    <span>Reason (sent to the customer)</span>
                    <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. No crew free that morning" />
                  </label>
                  <div className="actions">
                    <button type="button" className="btn btn-danger" disabled={reason.trim().length < 5 || busyId === b.id}
                      onClick={() => { setBusyId(b.id); act(() => rejectRequest(b.id, reason, token)); }}>Confirm reject</button>
                    <button type="button" className="btn btn-ghost" onClick={() => setRejecting(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
