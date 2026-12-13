import { useCallback, useState } from 'react';
import { getAdminOverview } from '../../api.js';
import Stat from '../../components/Stat.jsx';
import BarChart from '../../components/BarChart.jsx';
import { useLiveRefresh } from '../../components/live/LiveContext.jsx';

const day = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
function duration(s) {
  const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600); const m = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

// Screen S1 - Admin overview: KPIs and the 7-day bookings chart (PB-15).
export default function AdminHome({ token, onNavigate }) {
  const [o, setO] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => getAdminOverview(token).then((d) => { setO(d); setError(''); }).catch((e) => setError(e.message)), [token]);
  useLiveRefresh(load, { every: 30000 });
  const k = o?.kpis;

  return (
    <>
      <div className="page-head"><h1>Platform overview</h1><p className="muted">Screen S1 · Super Admin</p></div>
      {error && <div className="alert">{error}</div>}
      <div className="stats">
        <Stat label="Bookings today" value={k ? k.bookingsToday : '…'} />
        <Stat label="Trucks on the road" value={k ? k.activeTrucks : '…'} tone="orange" />
        <button type="button" className="stat-link" onClick={() => onNavigate('verify')}>
          <Stat label="Pending verifications" value={k ? k.pendingVerifications : '…'} tone="purple" />
        </button>
        <Stat label="API availability" value={k ? `${k.uptime.availabilityPct}%` : '…'} tone="green" />
      </div>
      {k && <p className="muted small">Up {duration(k.uptime.seconds)} since the last restart · {k.uptime.checks} database checks{k.uptime.lastError ? ` · last error: ${k.uptime.lastError.message}` : ''}</p>}

      <section className="card">
        <div className="card-head"><h3>Bookings, last 7 days</h3><button type="button" className="link-btn" onClick={() => onNavigate('reports')}>Full reports</button></div>
        {o && (
          <BarChart
            ariaLabel="Bookings per day for the last 7 days"
            data={o.last7Days.map((d) => ({ label: d.date, short: day(d.date), value: d.bookings }))}
            tooltip={(d) => <><strong>{day(d.label)}</strong><span>{d.value} booking{d.value === 1 ? '' : 's'}</span></>}
          />
        )}
      </section>

      {o && (
        <section className="card">
          <div className="card-head"><h3>Users</h3><button type="button" className="link-btn" onClick={() => onNavigate('users')}>Manage users</button></div>
          <div className="role-counts">
            <div><strong>{o.usersByRole.customer}</strong><span>Customers</span></div>
            <div><strong>{o.usersByRole.agency_staff}</strong><span>Agency staff</span></div>
            <div><strong>{o.usersByRole.driver}</strong><span>Drivers</span></div>
            <div><strong>{o.usersByRole.admin}</strong><span>Admins</span></div>
          </div>
        </section>
      )}
    </>
  );
}
