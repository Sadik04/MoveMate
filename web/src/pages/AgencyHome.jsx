import { useCallback, useState } from 'react';
import { api } from '../api.js';
import { taka, prettyDate } from '../format.js';
import Stat from '../components/Stat.jsx';
import AccessCheck from '../components/AccessCheck.jsx';
import StageBadge from '../components/booking/StageBadge.jsx';
import { useLiveRefresh } from '../components/live/LiveContext.jsx';

const VERIFY_LABEL = { verified: 'Verified', pending: 'Pending verification', rejected: 'Rejected' };

// Screen A1 - KPI tiles, live jobs (updated the moment a driver taps a status) and recent requests.
export default function AgencyHome({ token, onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    api('/api/agency/dashboard', { token }).then((d) => { setData(d); setError(null); }).catch(setError);
  }, [token]);
  useLiveRefresh(load);

  return (
    <>
      <div className="page-head">
        <h1>{data ? data.agency.name : 'Agency dashboard'}</h1>
        <p className="muted">
          Screen A1 · Agency dashboard
          {data && (
            <span className={`status ${data.agency.verificationStatus === 'verified' ? 'ok' : 'warn'}`}>
              {VERIFY_LABEL[data.agency.verificationStatus]}
            </span>
          )}
        </p>
      </div>
      {error && <div className="alert">{error.message}</div>}
      {data?.readiness && !data.readiness.ready && (
        <section className="card readiness" aria-label="Getting listed">
          <div className="card-head">
            <div>
              <h3>Get listed for customers</h3>
              <p className="muted small">Customers can only find and book you when all of these are done.</p>
            </div>
          </div>
          <ul>
            {data.readiness.steps.map((s) => (
              <li key={s.key} className={s.done ? 'done' : ''}>
                <span className="tick" aria-hidden="true">{s.done ? '✓' : '!'}</span>
                <div><strong>{s.label}</strong>{!s.done && <small>{s.hint}</small>}</div>
                {!s.done && s.key === 'baseArea' && <button type="button" className="link-btn" onClick={() => onNavigate('profile')}>Open Profile</button>}
                {!s.done && (s.key === 'vehicles' || s.key === 'drivers') && <button type="button" className="link-btn" onClick={() => onNavigate('fleet')}>Open Fleet &amp; Crew</button>}
                {!s.done && s.key === 'verified' && <button type="button" className="link-btn" onClick={() => onNavigate('profile')}>Upload licence</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="stats">
        <Stat label="New requests" value={data ? data.requests.pending : '…'} />
        <Stat label="Active jobs" value={data ? data.requests.active : '…'} tone="orange" />
        <Stat label="Free trucks" value={data ? `${data.vehicles.available}/${data.vehicles.total}` : '…'} tone="green" />
        <Stat label="Revenue (completed)" value={data ? taka(data.revenue.total) : '…'} tone="purple" />
      </div>

      <section className="card">
        <div className="card-head">
          <h3>Live jobs {data?.liveJobs?.length > 0 && <span className="count-pill">{data.liveJobs.length} on the road</span>}</h3>
        </div>
        {data && data.liveJobs.length === 0 && <p className="muted">No trucks on the road right now. Jobs appear here when a driver accepts.</p>}
        {data?.liveJobs?.length > 0 && (
          <table className="table">
            <thead><tr><th>Booking</th><th>Route</th><th>Truck · driver</th><th>Status</th><th /></tr></thead>
            <tbody>
              {data.liveJobs.map((b) => (
                <tr key={b.id}>
                  <td><strong>{b.bookingNo}</strong></td>
                  <td>{b.pickup.areaName} → {b.dropoff.areaName}</td>
                  <td>{b.assignment?.vehicle.plateNo} · {b.assignment?.driver?.name}</td>
                  <td><StageBadge stage={b.stage} /></td>
                  <td><button type="button" className="link-btn" onClick={() => onNavigate('track', { bookingId: b.id })}>Track</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div className="two-col">
        <section className="card">
          <div className="card-head">
            <h3>Recent requests</h3>
            <button type="button" className="link-btn" onClick={() => onNavigate('requests')}>Open requests</button>
          </div>
          <ul className="updates">
            {(data?.recent || []).map((b) => (
              <li key={b.id} className="recent-row">
                <strong>{b.bookingNo} · {b.customer.name}</strong>
                <span>{prettyDate(b.moveDate)} · {b.pickup.areaName} → {b.dropoff.areaName}</span>
                <StageBadge stage={b.stage} />
              </li>
            ))}
            {data && data.recent.length === 0 && <li>No requests yet.</li>}
          </ul>
        </section>
        <div className="quick-links stacked">
          <button type="button" className="card quick" onClick={() => onNavigate('assign')}><strong>Assign trucks</strong><span>Nearest truck & driver for accepted bookings (A3)</span></button>
          <button type="button" className="card quick" onClick={() => onNavigate('fleet')}><strong>Fleet &amp; crew</strong><span>Add vehicles, set Available / On job / Maintenance (A4)</span></button>
          <button type="button" className="card quick" onClick={() => onNavigate('profile')}><strong>Agency profile</strong><span>Details, service areas, trade licence (A5)</span></button>
        </div>
      </div>
      <AccessCheck token={token} />
    </>
  );
}
