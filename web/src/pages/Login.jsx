import { useState } from 'react';
import { login } from '../api.js';
import AuthLayout from './AuthLayout.jsx';
import VerifyEmail from '../components/VerifyEmail.jsx';

const DEMO = [
  ['Admin', 'admin@movemate.com', 'Admin@1234'],
  ['Agency', 'agency@movemate.com', 'Agency@1234'],
  ['Customer', 'customer@movemate.com', 'Customer@1234'],
  ['Driver', 'driver@movemate.com', 'Driver@1234'],
];

export default function Login({ onAuthenticated, onShowRegister, notice, onShowEstimate, estimateLabel }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null); // account exists but the email is not verified yet

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setFields({});
    setBusy(true);
    try {
      onAuthenticated(await login(identifier.trim(), password));
    } catch (err) {
      if (err.body?.code === 'EMAIL_NOT_VERIFIED') {
        setPending(err.body);
        setBusy(false);
        return;
      }
      setError(err.message);
      setFields(err.fields);
      setBusy(false);
    }
  }

  if (pending) {
    return <VerifyEmail pending={pending} onAuthenticated={onAuthenticated} onBack={() => setPending(null)} />;
  }

  return (
    <AuthLayout>
      <form className="auth-card" onSubmit={handleSubmit} noValidate>
        <h1>Welcome back</h1>
        <p className="muted">Log in to manage moves, requests and your fleet.</p>

        {notice && <div className="notice" role="status">{notice}</div>}
        {error && <div className="alert" role="alert">{error}</div>}

        <label className="field">
          <span>Email or phone</span>
          <input
            type="text"
            autoComplete="username"
            placeholder="you@example.com or 017XXXXXXXX"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            aria-invalid={Boolean(fields.identifier)}
            required
          />
          {fields.identifier && <small className="field-error">{fields.identifier}</small>}
        </label>

        <label className="field">
          <span>Password</span>
          <div className="password-row">
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(fields.password)}
              required
            />
            <button type="button" className="link-btn" onClick={() => setShowPassword((s) => !s)}>
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {fields.password && <small className="field-error">{fields.password}</small>}
        </label>

        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>

        <button type="button" className="btn btn-orange btn-block" onClick={onShowEstimate}>
          {estimateLabel} <span className="btn-sub">· no account needed</span>
        </button>

        <p className="switch">
          New to MoveMate? <button type="button" className="link-btn" onClick={onShowRegister}>Create an account</button>
        </p>

        <div className="demo">
          <span>Demo accounts (from <code>npm run db:setup</code>)</span>
          <div className="demo-chips">
            {DEMO.map(([label, email, pw]) => (
              <button
                key={label}
                type="button"
                className="chip"
                onClick={() => { setIdentifier(email); setPassword(pw); setError(''); setFields({}); }}
              >
                {label}
              </button>
            ))}
          </div>
          <small className="muted demo-more">
            Each agency has its own login: <code>bashundhara@movemate.com</code>, <code>gulshan@movemate.com</code>, <code>dhakapackers@movemate.com</code>, <code>quickshift@movemate.com</code>, <code>oldtown@movemate.com</code>, <code>savar@movemate.com</code>, <code>fastmove@movemate.com</code> (Agency@1234). Their drivers: <code>driver.&lt;name&gt;@movemate.com</code> (Driver@1234).
          </small>
        </div>
      </form>
    </AuthLayout>
  );
}
