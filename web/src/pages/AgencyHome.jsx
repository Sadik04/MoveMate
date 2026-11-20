import useApi from '../components/useApi.js';
import Stat from '../components/Stat.jsx';
import AccessCheck from '../components/AccessCheck.jsx';

const VERIFY_LABEL = { verified: 'Verified', pending: 'Pending verification', rejected: 'Rejected' };

export default function AgencyHome({ token }) {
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
      <section className="card info">
        <h3>Coming next</h3>
        <p className="muted">Incoming requests (A2) arrive in Sprint 3; vehicle assignment and fleet management (A3–A5) in Sprint 4.</p>
      </section>
      <AccessCheck token={token} />
    </>
  );
}
