import { useEffect, useState } from 'react';
import { downloadFile, getReports } from '../../api.js';
import { taka } from '../../format.js';
import BarChart, { Gauge } from '../../components/BarChart.jsx';

const todayDhaka = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
const minus = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const short = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// Screen S4 - Reports: bookings per day, completion-rate gauge, top agencies, date filter, CSV export (PB-15).
export default function AdminReports({ token }) {
  const [to, setTo] = useState(todayDhaka());
  const [from, setFrom] = useState(minus(todayDhaka(), 29));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getReports(from, to, token).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
  }, [from, to, token]);

  const preset = (days) => { const t = todayDhaka(); setTo(t); setFrom(minus(t, days - 1)); };
  const t = data?.totals;

  return (
    <>
      <div className="page-head row-between">
        <div><h1>Reports</h1><p className="muted">Screen S4 · Bookings created between the two dates (Dhaka time)</p></div>
        <button type="button" className="btn btn-primary"
          onClick={() => downloadFile(`/api/admin/reports.csv?from=${from}&to=${to}`, token, `movemate-bookings-${from}-to-${to}.csv`).catch((e) => setError(e.message))}>
          Export CSV
        </button>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      <section className="card filters">
        <label className="field"><span>From</span><input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field"><span>To</span><input type="date" value={to} min={from} max={todayDhaka()} onChange={(e) => setTo(e.target.value)} /></label>
        <div className="sort-chips">
          <button type="button" className="chip" onClick={() => preset(7)}>Last 7 days</button>
          <button type="button" className="chip" onClick={() => preset(30)}>Last 30 days</button>
          <button type="button" className="chip" onClick={() => preset(90)}>Last 90 days</button>
        </div>
      </section>

      {t && (
        <div className="report-top">
          <section className="card gauge-card">
            <Gauge value={t.completionRate} label="completion rate" />
            <p className="muted small">{t.completed} completed · {t.cancelled} cancelled · {t.open} still open</p>
          </section>
          <div className="stats">
            <div className="stat tone-blue"><span>Bookings</span><strong>{t.bookings}</strong></div>
            <div className="stat tone-green"><span>Completed</span><strong>{t.completed}</strong></div>
            <div className="stat tone-purple"><span>Revenue (completed)</span><strong>{taka(t.revenue)}</strong></div>
          </div>
        </div>
      )}

      {data && (
        <section className="card">
          <div className="card-head"><h3>Bookings per day</h3></div>
          <BarChart
            ariaLabel={`Bookings per day from ${from} to ${to}`}
            data={data.bookingsPerDay.map((d) => ({ ...d, label: d.date, short: short(d.date), value: d.total }))}
            tooltip={(d) => <><strong>{short(d.label)}</strong><span>{d.total} booked · {d.completed} completed · {d.cancelled} cancelled</span></>}
          />
        </section>
      )}

      {data && (
        <section className="card">
          <div className="card-head"><h3>Top agencies</h3></div>
          <table className="table">
            <thead><tr><th>#</th><th>Agency</th><th className="num">Bookings</th><th className="num">Completed</th><th className="num">Revenue</th><th className="num">Rating</th></tr></thead>
            <tbody>
              {data.topAgencies.map((a, i) => (
                <tr key={a.id}><td>{i + 1}</td><td><strong>{a.name}</strong></td><td className="num">{a.bookings}</td><td className="num">{a.completed}</td><td className="num">{taka(a.revenue)}</td><td className="num">★ {a.rating.toFixed(2)} ({a.ratingCount})</td></tr>
              ))}
              {data.topAgencies.length === 0 && <tr><td colSpan="6" className="muted">No bookings in this period.</td></tr>}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
