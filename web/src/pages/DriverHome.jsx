import { useCallback, useState } from 'react';
import { acceptJob, getDriverJobs, rejectJob } from '../api.js';
import { prettyDate } from '../format.js';
import { useLiveRefresh } from '../components/live/LiveContext.jsx';
import StageBadge from '../components/booking/StageBadge.jsx';
import AccessCheck from '../components/AccessCheck.jsx';

// Screen D1 - Assigned jobs (PB-10). New dispatches have Accept / Reject; others open the job.
export default function DriverHome({ token, profile, onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getDriverJobs(token));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [token]);
  useLiveRefresh(load);

  async function accept(job) {
    setBusy(true);
    try {
      await acceptJob(job.id, token);
      onNavigate('job', { jobId: job.id });
    } catch (err) {
      setError(err.message);
      load();
    } finally {
      setBusy(false);
    }
  }

  async function reject(job) {
    setBusy(true);
    try {
      await rejectJob(job.id, reason, token);
      setRejecting(null);
      setReason('');
      load();
    } catch (err) {
      setError(err.fields?.reason || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>My jobs</h1>
        <p className="muted">Screen D1 · Drivers mainly use the mobile app{profile?.licenseNo && <> · Licence {profile.licenseNo}</>}</p>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}

      {data && data.jobs.length === 0 && (
        <section className="card empty"><strong>No jobs assigned.</strong><p className="muted">New jobs from your agency appear here straight away.</p></section>
      )}
      <div className="booking-list">
        {(data?.jobs || []).map((j) => (
          <article key={j.id} className={`card booking${j.needsResponse ? ' new-job' : ''}`}>
            <div className="booking-top">
              <div>
                <h3>{j.bookingNo} · {prettyDate(j.moveDate)} at {j.moveTime}</h3>
                <p className="muted">{j.pickup.address} → {j.dropoff.address}</p>
              </div>
              {j.needsResponse ? <span className="status warn">New dispatch</span> : <StageBadge stage={j.status} />}
            </div>
            <div className="booking-facts">
              <div><span>Load</span><strong>{j.homeType} · {j.loadM3} m³</strong></div>
              <div><span>Truck</span><strong>{j.vehiclePlate}</strong></div>
              <div><span>Crew</span><strong>{j.crewSize} packers</strong></div>
              <div><span>Customer</span><strong>{j.customer.name}</strong></div>
            </div>
            {j.needsResponse && rejecting !== j.id && (
              <div className="actions">
                <button type="button" className="btn btn-ok" disabled={busy} onClick={() => accept(j)}>Accept job</button>
                <button type="button" className="btn btn-danger-outline" disabled={busy} onClick={() => { setRejecting(j.id); setReason(''); }}>Reject</button>
              </div>
            )}
            {rejecting === j.id && (
              <div className="reject-box">
                <label className="field">
                  <span>Why can’t you take this job? (the agency will see this)</span>
                  <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Truck needs repair today" autoFocus />
                </label>
                <div className="actions">
                  <button type="button" className="btn btn-danger" disabled={busy || reason.trim().length < 5} onClick={() => reject(j)}>Send rejection</button>
                  <button type="button" className="btn btn-ghost" onClick={() => setRejecting(null)}>Cancel</button>
                </div>
              </div>
            )}
            {!j.needsResponse && (
              <button type="button" className="btn btn-primary fit" onClick={() => onNavigate('job', { jobId: j.id })}>Open job</button>
            )}
          </article>
        ))}
      </div>

      {data?.completed?.length > 0 && (
        <section className="card">
          <div className="card-head"><h3>Recently completed</h3></div>
          <ul className="updates">
            {data.completed.map((j) => (
              <li key={j.id}><strong>{j.bookingNo} · {prettyDate(j.moveDate)}</strong><span>{j.pickup.areaName} → {j.dropoff.areaName}{j.invoice ? ` · ${j.invoice.invoiceNo}` : ''}</span></li>
            ))}
          </ul>
        </section>
      )}
      <AccessCheck token={token} />
    </>
  );
}
