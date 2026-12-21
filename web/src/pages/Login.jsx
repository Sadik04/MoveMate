import { useState } from 'react';
import { login } from '../api.js';
import AuthLayout from './AuthLayout.jsx';
import VerifyEmail from '../components/VerifyEmail.jsx';
import ForgotPassword from '../components/ForgotPassword.jsx';


export default function Login({ onAuthenticated, onShowRegister, notice, onShowEstimate, estimateLabel }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null); // account exists but the email is not verified yet
  const [forgot, setForgot] = useState(false);   // "Forgot password?" screen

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
  if (forgot) {
    return (
      <ForgotPassword
        initialEmail={identifier.includes('@') ? identifier.trim() : ''}
        onAuthenticated={onAuthenticated}
        onBack={() => setForgot(false)}
      />
    );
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
        <p className="forgot-row">
          <button type="button" className="link-btn" onClick={() => { setError(''); setForgot(true); }}>Forgot password?</button>
        </p>

        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>

        <button type="button" className="btn btn-orange btn-block" onClick={onShowEstimate}>
          {estimateLabel} <span className="btn-sub">· no account needed</span>
        </button>

        <p className="switch">
          New to MoveMate? <button type="button" className="link-btn" onClick={onShowRegister}>Create an account</button>
        </p>
      </form>
    </AuthLayout>
  );
}
