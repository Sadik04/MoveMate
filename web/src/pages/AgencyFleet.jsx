import { useCallback, useEffect, useState } from 'react';
import { addDriver, addVehicle, getFleet, setCrew, setVehicleStatus } from '../api.js';
import { prettyDate } from '../format.js';

// Screen A4 - Fleet & crew (PB-08). Status changes reach customer matching immediately.
const DRIVER_STATUS = { verified: ['Verified', 'ok'], pending: ['Waiting for MoveMate', 'warn'], rejected: ['Rejected', 'denied'] };

/** Add a driver: create their login, or link a driver who already signed up (by email). */
function AddDriver({ token, onAdded }) {
  const EMPTY = { fullName: '', email: '', phone: '', licenseNo: '', password: '' };
  const [mode, setMode] = useState(null); // null | 'new' | 'existing'
  const [form, setForm] = useState(EMPTY);
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setFields({});
    setError('');
    try {
      const body = mode === 'existing' ? { email: form.email } : form;
      const r = await addDriver(body, token);
      onAdded(r.linked ? `${r.driver.name} joined your team.` : `${r.driver.name} was added. MoveMate will verify the licence before they can take jobs.`);
      setForm(EMPTY);
      setMode(null);
    } catch (err) {
      setFields(err.fields || {});
      setError(err.message);
    }
  }

  if (!mode) {
    return (
      <div className="actions">
        <button type="button" className="btn btn-secondary" onClick={() => setMode('new')}>+ New driver</button>
        <button type="button" className="link-btn" onClick={() => setMode('existing')}>Driver already has an account?</button>
      </div>
    );
  }
  const input = (k, label, props = {}) => (
    <label className="field">
      <span>{label}</span>
      <input value={form[k]} onChange={set(k)} aria-invalid={Boolean(fields[k])} {...props} />
      {fields[k] && <small className="field-error">{fields[k]}</small>}
    </label>
  );
  return (
    <form className="add-driver" onSubmit={submit} noValidate>
      {error && <div className="alert">{error}</div>}
      {mode === 'new' && input('fullName', 'Full name', { placeholder: 'Rafiq Islam' })}
      {input('email', mode === 'existing' ? "Driver's account email" : 'Email (their login)', { type: 'email', placeholder: 'driver@example.com' })}
      {mode === 'new' && (
        <>
          <div className="two-col">
            {input('phone', 'Phone', { type: 'tel', placeholder: '018XXXXXXXX' })}
            {input('licenseNo', 'Driving licence no.', { placeholder: 'DHA-DL-2026-0001' })}
          </div>
          {input('password', 'Temporary password', { type: 'text', placeholder: 'At least 8 characters, letters and numbers' })}
          <p className="muted small">Give the driver their email and this password; they log in on the MoveMate app.</p>
        </>
      )}
      <div className="actions">
        <button type="submit" className="btn btn-primary">{mode === 'existing' ? 'Add to my team' : 'Add driver'}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setMode(null)}>Cancel</button>
      </div>
    </form>
  );
}

const STATUS = { available: ['Available', 'ok'], on_job: ['On job', 'warn'], maintenance: ['Maintenance', 'denied'] };

export default function AgencyFleet({ token }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [form, setForm] = useState({ plateNo: '', type: 'mini_truck', capacityM3: 12 });
  const [fields, setFields] = useState({});
  const [crew, setCrewValue] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await getFleet(token);
      setData(d);
      setCrewValue(String(d.crewAvailable));
    } catch (err) {
      setError(err.message);
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const flash = (msg) => { setSaved(msg); setTimeout(() => setSaved(''), 2500); };

  async function changeStatus(v, status) {
    try {
      await setVehicleStatus(v.id, status, token);
      flash(`${v.plateNo} is now ${STATUS[status][0].toLowerCase()}. Customers see the change straight away.`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function add(e) {
    e.preventDefault();
    setFields({});
    try {
      await addVehicle(form, token);
      flash(`${form.plateNo.toUpperCase()} added.`);
      setForm({ plateNo: '', type: form.type, capacityM3: form.capacityM3 });
      load();
    } catch (err) {
      setFields(err.fields || {});
      setError(err.message);
    }
  }

  async function saveCrew() {
    try {
      await setCrew(Number(crew), token);
      flash('Crew updated.');
    } catch (err) {
      setError(err.message);
    }
  }

  if (!data) return error ? <div className="alert">{error}</div> : <p className="muted">Loading fleet…</p>;

  return (
    <>
      <div className="page-head">
        <h1>Fleet &amp; crew</h1>
        <p className="muted">Screen A4 · {data.vehicles.length} vehicles · {data.drivers.length} drivers</p>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {saved && <div className="notice" role="status">{saved}</div>}

      <section className="card">
        <div className="card-head"><h3>Vehicles</h3></div>
        <table className="table">
          <thead><tr><th>Plate</th><th>Type</th><th>Capacity</th><th>Next job</th><th>Status</th></tr></thead>
          <tbody>
            {data.vehicles.map((v) => (
              <tr key={v.id}>
                <td><strong>{v.plateNo}</strong></td>
                <td>{v.label}</td>
                <td>{v.capacityM3} m³</td>
                <td>{v.nextJob ? `${v.nextJob.bookingNo} · ${prettyDate(v.nextJob.moveDate.slice(0, 10))}` : <span className="muted">—</span>}</td>
                <td>
                  <select className={`status-select ${STATUS[v.status][1]}`} value={v.status} onChange={(e) => changeStatus(v, e.target.value)} aria-label={`Status of ${v.plateNo}`}>
                    {data.options.statuses.map((s) => <option key={s} value={s}>{STATUS[s][0]}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <form className="card" onSubmit={add} noValidate>
        <div className="card-head"><h3>Add a vehicle</h3></div>
        <div className="add-vehicle">
          <label className="field">
            <span>Number plate</span>
            <input value={form.plateNo} onChange={(e) => setForm({ ...form, plateNo: e.target.value })} placeholder="DHA-METRO-T 15-1234" aria-invalid={Boolean(fields.plateNo)} />
            {fields.plateNo && <small className="field-error">{fields.plateNo}</small>}
          </label>
          <label className="field">
            <span>Type</span>
            <select value={form.type} onChange={(e) => {
              const t = data.options.types.find((x) => x.type === e.target.value);
              setForm({ ...form, type: t.type, capacityM3: t.capacityM3 });
            }}>
              {data.options.types.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Capacity (m³)</span>
            <input type="number" min="1" max="60" value={form.capacityM3} onChange={(e) => setForm({ ...form, capacityM3: e.target.value })} aria-invalid={Boolean(fields.capacityM3)} />
            {fields.capacityM3 && <small className="field-error">{fields.capacityM3}</small>}
          </label>
          <button type="submit" className="btn btn-primary">+ Add vehicle</button>
        </div>
      </form>

      <div className="two-col">
        <section className="card">
          <div className="card-head"><h3>Crew</h3></div>
          <div className="crew-row">
            <label className="field">
              <span>Packers available</span>
              <input type="number" min="0" max="200" value={crew} onChange={(e) => setCrewValue(e.target.value)} />
            </label>
            <button type="button" className="btn btn-secondary" onClick={saveCrew}>Save</button>
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h3>Drivers</h3></div>
          <ul className="updates">
            {data.drivers.map((d) => (
              <li key={d.id} className="driver-row">
                <strong>{d.name}</strong>
                <span>{d.licenseNo}{d.phone ? ` · ${d.phone}` : ''}</span>
                <span className={`status ${DRIVER_STATUS[d.verificationStatus][1]}`}>{DRIVER_STATUS[d.verificationStatus][0]}</span>
              </li>
            ))}
            {data.drivers.length === 0 && <li>No drivers yet. Add one below.</li>}
          </ul>
          <AddDriver token={token} onAdded={(msg) => { flash(msg); load(); }} />
        </section>
      </div>
    </>
  );
}
