import useApi from '../components/useApi.js';
import Stat from '../components/Stat.jsx';
import AccessCheck from '../components/AccessCheck.jsx';

const VERIFY_LABEL = { verified: 'Verified', pending: 'Pending verification', rejected: 'Rejected' };

export default function AgencyHome({ token, onNavigate }) {
  const { data, error } = useApi('/api/agency/dashboard', token);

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
      <div className="stats">
        <Stat label="New requests" value={data ? data.requests.pending : '…'} />
        <Stat label="Active jobs" value={data ? data.requests.active : '…'} tone="orange" />
        <Stat label="Free trucks" value={data ? data.vehicles.available : '…'} tone="green" />
        <Stat label="Total vehicles" value={data ? data.vehicles.total : '…'} tone="purple" />
      </div>
      <section className="card plan-card">
        <div>
          <h3>{data && data.requests.pending > 0 ? `${data.requests.pending} request(s) waiting for you` : 'Booking requests'}</h3>
          <p>Accept or reject new bookings from customers (screen A2).</p>
        </div>
        <button type="button" className="btn btn-light" onClick={() => onNavigate('requests')}>Open requests</button>
      </section>
      <section className="card info">
        <h3>Coming next</h3>
        <p className="muted">Vehicle &amp; driver assignment and fleet management (A3–A5) arrive in Sprint 4.</p>
      </section>
      <AccessCheck token={token} />
    </>
  );
}
