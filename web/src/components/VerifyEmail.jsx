import { useEffect, useState } from 'react';
import { resendCode, verifyEmail } from '../api.js';
import AuthLayout from '../pages/AuthLayout.jsx';

// Release 1.1: after sign-up (or when an unverified account logs in) the user types
// the 6-digit code that was emailed to them. A right code logs them in.
// `pending` = { email, message, retryAfter, devCode? } from the server.
export default function VerifyEmail({ pending, onAuthenticated, onBack }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState(pending.message || `We sent a 6-digit code to ${pending.email}.`);
  const [devCode, setDevCode] = useState(pending.devCode || '');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(pending.retryAfter ?? 60);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      onAuthenticated(await verifyEmail(pending.email, code.trim()));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function handleResend() {
    setError('');
    try {
      const r = await resendCode(pending.email);
      setInfo(r.message);
      setDevCode(r.devCode || '');
      setCode('');
      setWait(r.retryAfter ?? 60);
    } catch (err) {
      setError(err.message);
      if (err.body?.retryAfter) setWait(err.body.retryAfter);
    }
  }

  return (
    <AuthLayout>
      <form className="auth-card" onSubmit={handleSubmit} noValidate>
        <h1>Check your email</h1>
        <p className="muted">Enter the code we sent to <strong>{pending.email}</strong>. It works for 10 minutes. If you can't find it, look in your spam folder.</p>

        {info && <div className="notice" role="status">{info}</div>}
        {devCode && (
          <div className="notice dev-code" role="status">
            Test mode (no email service set up): your code is <strong>{devCode}</strong>
          </div>
        )}
        {error && <div className="alert" role="alert">{error}</div>}

        <label className="field">
          <span>6-digit code</span>
          <input
            className="code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="••••••"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            aria-invalid={Boolean(error)}
            autoFocus
          />
        </label>

        <button type="submit" className="btn btn-primary btn-block" disabled={busy || code.length !== 6}>
          {busy ? 'Checking…' : 'Verify and continue'}
        </button>

        <p className="switch">
          Didn't get it?{' '}
          {wait > 0
            ? <span>Send a new code in {wait}s</span>
            : <button type="button" className="link-btn" onClick={handleResend}>Send a new code</button>}
        </p>
        <p className="switch">
          <button type="button" className="link-btn" onClick={onBack}>Back</button>
        </p>
      </form>
    </AuthLayout>
  );
}
