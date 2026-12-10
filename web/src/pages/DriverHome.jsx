import { useCallback, useEffect, useState } from 'react';
import { api, getNotifications, readAllNotifications } from '../api.js';
import { prettyDate, timeAgo } from '../format.js';
import AccessCheck from '../components/AccessCheck.jsx';

// Screen D1 - Assigned jobs. New assignments from the agency (Sprint 4) appear here within 5 seconds.
export default function DriverHome({ token, profile }) {
  const [jobs, setJobs] = useState(null);
  const [notes, setNotes] = useState({ unread: 0, notifications: [] });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [j, n] = await Promise.all([api('/api/driver/jobs', { token }), getNotifications(token)]);
      setJobs(j.jobs);
      setNotes(n);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [token]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <>
      <div className="page-head">
        <h1>My jobs</h1>
        <p className="muted">
          Screen D1 · Drivers mainly use the mobile app
          {profile?.licenseNo && <> · Licence {profile.licenseNo}</>}
        </p>
      </div>
      {error && <div className="alert">{error}</div>}

      {notes.notifications.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h3>Updates {notes.unread > 0 && <span className="count-pill">{notes.unread} new</span>}</h3>
            {notes.unread > 0 && <button type="button" className="link-btn" onClick={async () => { await readAllNotifications(token); load(); }}>Mark all as read</button>}
          </div>
          <ul className="updates">
            {notes.notifications.slice(0, 5).map((n) => (
              <li key={n.id} className={n.isRead ? '' : 'unread'}><strong>{n.title}</strong><span>{n.message}</span><small>{timeAgo(n.createdAt)}</small></li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <div className="card-head"><h3>Assigned jobs</h3></div>
        {jobs && jobs.length === 0 && <p className="muted">No jobs assigned yet. Your agency assigns jobs from the Assign page.</p>}
        {(jobs || []).map((j) => (
          <div key={j.id} className="job">
            <strong>{j.bookingNo} · {prettyDate(j.moveDate)} at {j.moveTime}</strong>
            <span>{j.pickup} → {j.dropoff}</span>
            <span className="muted">Truck {j.vehiclePlate} · {j.loadM3} m³ · {j.crewSize} packers · Customer {j.customer.phone}</span>
          </div>
        ))}
        <p className="muted small">Accepting a dispatch and updating the transit status come in Sprint 5.</p>
      </section>
      <AccessCheck token={token} />
    </>
  );
}
