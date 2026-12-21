import { useEffect, useState } from 'react';
import { getCatalog, register } from '../api.js';
import AuthLayout from './AuthLayout.jsx';
import VerifyEmail from '../components/VerifyEmail.jsx';

const ROLES = [
  ['customer', 'Customer', 'Book and track moves'],
  ['agency_staff', 'Moving agency', 'Receive requests, manage fleet'],
  ['driver', 'Driver / packer', 'Get jobs and update status'],
];

const EMPTY = { fullName: '', email: '', phone: '', password: '', role: 'customer', agencyName: '', baseArea: '', licenseNo: '' };

export default function Register({ onAuthenticated, onShowLogin, notice }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const [areas, setAreas] = useState([]);
  const [pending, setPending] = useState(null); // waiting for the emailed code
  useEffect(() => { getCatalog().then((c) => setAreas(c.areas)).catch(() => {}); }, []);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setFields({});
    setBusy(true);
    const body = { ...form };
    if (!body.phone) delete body.phone;
    if (body.role !== 'agency_staff') delete body.agencyName;
    if (body.role !== 'agency_staff' || !body.baseArea) delete body.baseArea;
    if (body.role !== 'driver') delete body.licenseNo;
    try {
      const result = await register(body);
      if (result.needsVerification) {
        setPending(result);
        setBusy(false);
        return;
      }
      onAuthenticated(result);
    } catch (err) {
      setError(err.message);
      setFields(err.fields);
      setBusy(false);
    }
  }

  const field = (key, label, props = {}) => (
    <label className="field">
      <span>{label}</span>
      <input value={form[key]} onChange={set(key)} aria-invalid={Boolean(fields[key])} {...props} />
      {fields[key] && <small className="field-error">{fields[key]}</small>}
    </label>
  );

  if (pending) {
    return <VerifyEmail pending={pending} onAuthenticated={onAuthenticated} onBack={() => setPending(null)} />;
  }

  return (
    <AuthLayout>
      <form className="auth-card" onSubmit={handleSubmit} noValidate>
        <h1>Create your account</h1>
        <p className="muted">Choose how you will use MoveMate.</p>

        {notice && <div className="notice" role="status">{notice}</div>}
        {error && <div className="alert" role="alert">{error}</div>}

        <div className="role-grid" role="radiogroup" aria-label="Account type">
          {ROLES.map(([value, label, hint]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={form.role === value}
              className={`role-option${form.role === value ? ' selected' : ''}`}
              onClick={() => setForm((f) => ({ ...f, role: value }))}
            >
              <strong>{label}</strong>
              <small>{hint}</small>
            </button>
          ))}
        </div>

        {field('fullName', 'Full name', { autoComplete: 'name', placeholder: 'Rahim Uddin' })}
        <div className="two-col">
          {field('email', 'Email', { type: 'email', autoComplete: 'email', placeholder: 'you@example.com' })}
          {field('phone', 'Phone (optional)', { type: 'tel', autoComplete: 'tel', placeholder: '017XXXXXXXX' })}
        </div>
        {form.role === 'agency_staff' && field('agencyName', 'Agency name', { placeholder: 'Shifty Movers Ltd.' })}
        {form.role === 'agency_staff' && (
          <label className="field">
            <span>Where do your trucks start from?</span>
            <select value={form.baseArea} onChange={(e) => setForm((f) => ({ ...f, baseArea: e.target.value }))} aria-invalid={Boolean(fields.baseArea)}>
              <option value="">Choose your base area (you can also set it later)</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            {fields.baseArea ? <small className="field-error">{fields.baseArea}</small> : <small className="muted">Customers are matched with agencies within 25 km of their pickup.</small>}
          </label>
        )}
        {form.role === 'driver' && field('licenseNo', 'Driving licence number', { placeholder: 'DHA-DL-2026-0001' })}
        {field('password', 'Password', { type: 'password', autoComplete: 'new-password', placeholder: 'At least 8 characters, letters and numbers' })}

        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
        <p className="switch">
          Already have an account? <button type="button" className="link-btn" onClick={onShowLogin}>Log in</button>
        </p>
      </form>
    </AuthLayout>
  );
}
