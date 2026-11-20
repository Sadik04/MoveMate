import useApi from '../components/useApi.js';
import AccessCheck from '../components/AccessCheck.jsx';

export default function DriverHome({ token, profile }) {
  const { data, error } = useApi('/api/driver/jobs', token);
  return (
    <>
      <div className="page-head">
        <h1>My jobs</h1>
        <p className="muted">
          Screen D1 · Drivers mainly use the mobile app
          {profile?.licenseNo && <> · Licence {profile.licenseNo}</>}
        </p>
      </div>
      {error && <div className="alert">{error.message}</div>}
      <section className="card">
        {data && data.jobs.length === 0 && <p className="muted">No jobs assigned yet. Agencies assign jobs from Sprint 4.</p>}
        {data && data.jobs.map((j) => (
          <div key={j.id} className="job">
            <strong>{j.pickup} → {j.dropoff}</strong>
            <span className="muted">{new Date(j.moveDate).toLocaleString()} · {j.status}</span>
          </div>
        ))}
      </section>
      <AccessCheck token={token} />
    </>
  );
}
