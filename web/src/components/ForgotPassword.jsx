import { useEffect, useState } from 'react';
import { forgotPassword, resetPassword } from '../api.js';
import AuthLayout from '../pages/AuthLayout.jsx';

// Release 1.3: "Forgot password?" on the login page.
// Step 1: the user types their email and gets a 6-digit code by email.
// Step 2: they type the code and a new password; MoveMate saves it and logs them in.
export default function ForgotPassword({ initialEmail = '', onAuthenticated, onBack }) {
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [info, setInfo] = useState('');
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode(e) {
    e?.preventDefault();
    setError('');
    setFields({});
    setBusy(true);
    try {
      const r = await forgotPassword(email.trim());
      setInfo(r.message);
      setDevCode(r.devCode || '');
      setWait(r.retryAfter ?? 60);
      setCode('');
      setStep('code');
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
      if (err.body?.retryAfter) {
        setWait(err.body.retryAfter);
        setStep('code');
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitReset(e) {
    e.preventDefault();
    setError('');
    setFields({});
    if (password !== confirm) {
      setFields({ confirm: 'The two passwords are not the same.' });
      return;
    }
    setBusy(true);
    try {
      onAuthenticated(await resetPassword(email.trim(), code.trim(), password));
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
      setBusy(false);
    }
  }

  if (step === 'email') {
    return (
      <AuthLayout>
        <form className="auth-card" onSubmit={sendCode} noValidate>
          <h1>Forgot password?</h1>
          <p className="muted">Enter the email you signed up with. We'll send you a 6-digit code to choose a new password.</p>
          {error && <div className="alert" role="alert">{error}</div>}
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(fields.email)}
              autoFocus
              required
            />
            {fields.email && <small className="field-error">{fields.email}</small>}
          </label>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || !email.trim()}>
            {busy ? 'Sending…' : 'Send code'}
          </button>
          <p className="switch">
            <button type="button" className="link-btn" onClick={onBack}>Back to log in</button>
          </p>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form className="auth-card" onSubmit={submitReset} noValidate>
        <h1>Choose a new password</h1>
        <p className="muted">Enter the code we sent to <strong>{email}</strong> and your new password. The code works for 10 minutes; check Spam if you can't find it.</p>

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
            aria-invalid={Boolean(fields.code)}
            autoFocus
          />
          {fields.code && <small className="field-error">{fields.code}</small>}
        </label>

        <label className="field">
          <span>New password</span>
          <div className="password-row">
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="8+ characters, letters and numbers"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(fields.password)}
            />
            <button type="button" className="link-btn" onClick={() => setShowPassword((s) => !s)}>
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {fields.password && <small className="field-error">{fields.password}</small>}
        </label>

        <label className="field">
          <span>Confirm new password</span>
          <input
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Type it again"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            aria-invalid={Boolean(fields.confirm)}
          />
          {fields.confirm && <small className="field-error">{fields.confirm}</small>}
        </label>

        <button type="submit" className="btn btn-primary btn-block" disabled={busy || code.length !== 6 || !password || !confirm}>
          {busy ? 'Saving…' : 'Save new password and log in'}
        </button>

        <p className="switch">
          Didn't get it?{' '}
          {wait > 0
            ? <span>Send a new code in {wait}s</span>
            : <button type="button" className="link-btn" onClick={() => sendCode()}>Send a new code</button>}
        </p>
        <p className="switch">
          <button type="button" className="link-btn" onClick={() => setStep('email')}>Use a different email</button>
          {' · '}
          <button type="button" className="link-btn" onClick={onBack}>Back to log in</button>
        </p>
      </form>
    </AuthLayout>
  );
}
