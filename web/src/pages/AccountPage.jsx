import { useState } from 'react';
import { updateProfile } from '../api.js';

const ROLE_LABEL = { customer: 'Customer', driver: 'Driver / packer', agency_staff: 'Agency staff', admin: 'Super Admin' };

// Show +8801712345678 as 01712345678 in the form (the server accepts both).
const localPhone = (phone) => (phone ? phone.replace(/^\+880/, '0') : '');

// Release 1.3: My profile - every role can see their details and change their name and phone.
// The email is fixed: it is the login and where codes are sent.
export default function AccountPage({ token, user, onUserUpdated }) {
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(localPhone(user.phone));
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);

  const changed = fullName.trim() !== user.fullName || phone.trim() !== localPhone(user.phone);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaved('');
    setFields({});
    setBusy(true);
    try {
      const r = await updateProfile({ fullName: fullName.trim(), phone: phone.trim() }, token);
      onUserUpdated(r.user);
      setFullName(r.user.fullName);
      setPhone(localPhone(r.user.phone));
      setSaved(r.message);
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>My profile</h1>
        <p className="muted">Your account details. You can change your name and phone number.</p>
      </div>

      <form className="card account-card" onSubmit={handleSubmit} noValidate>
        {saved && <div className="notice" role="status">{saved}</div>}
        {error && <div className="alert" role="alert">{error}</div>}

        <label className="field">
          <span>Full name</span>
          <input
            type="text"
            autoComplete="name"
            value={fullName}
            onChange={(e) => { setFullName(e.target.value); setSaved(''); }}
            aria-invalid={Boolean(fields.fullName)}
            maxLength={100}
          />
          {fields.fullName && <small className="field-error">{fields.fullName}</small>}
        </label>

        <label className="field">
          <span>Phone (optional)</span>
          <input
            type="tel"
            autoComplete="tel"
            placeholder="017XXXXXXXX"
            value={phone}
            onChange={(e) => { setPhone(e.target.value); setSaved(''); }}
            aria-invalid={Boolean(fields.phone)}
          />
          {fields.phone && <small className="field-error">{fields.phone}</small>}
        </label>

        <label className="field">
          <span>Email</span>
          <input type="email" value={user.email} disabled aria-describedby="email-note" />
          <small id="email-note" className="muted field-note">Your email is your login and can't be changed.</small>
        </label>

        <dl className="account-facts">
          <div><dt>Account type</dt><dd>{ROLE_LABEL[user.role] || user.role}</dd></div>
          {user.createdAt && (
            <div><dt>Member since</dt><dd>{new Date(user.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</dd></div>
          )}
        </dl>

        <button type="submit" className="btn btn-primary" disabled={busy || !changed}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </form>
    </>
  );
}
