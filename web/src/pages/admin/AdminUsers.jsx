import { useEffect, useState } from 'react';
import { searchUsers, setUserActive } from '../../api.js';
import { ROLE_LABEL } from '../../components/Shell.jsx';

// Screen S3 - User management: search by name, email or role; suspend or reactivate (PB-15).
export default function AdminUsers({ token, me }) {
  const [filters, setFilters] = useState({ q: '', role: '', status: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [suspending, setSuspending] = useState(null);
  const [reason, setReason] = useState('');

  const load = () => searchUsers(filters, token).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
  useEffect(() => {
    const t = setTimeout(load, 250); // search as you type
    return () => clearTimeout(t);
  }, [filters.q, filters.role, filters.status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function change(u, active) {
    try {
      await setUserActive(u.id, active, reason, token);
      setNotice(`${u.fullName} ${active ? 'is active again' : 'is suspended and logged out everywhere'}.`);
      setSuspending(null);
      setReason('');
      load();
    } catch (err) {
      setError(err.fields?.reason || err.message);
    }
  }

  return (
    <>
      <div className="page-head"><h1>Users</h1><p className="muted">Screen S3 · {data ? `${data.total} user${data.total === 1 ? '' : 's'}` : ''}</p></div>
      {error && <div className="alert" role="alert">{error}</div>}
      {notice && <div className="notice" role="status">{notice}</div>}
      <section className="card filters">
        <label className="field grow"><span>Search</span><input type="search" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="Name, email or phone" /></label>
        <label className="field"><span>Role</span>
          <select value={filters.role} onChange={(e) => setFilters({ ...filters, role: e.target.value })}>
            <option value="">All roles</option>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="field"><span>Status</span>
          <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">Any</option><option value="active">Active</option><option value="suspended">Suspended</option>
          </select>
        </label>
      </section>
      <section className="card">
        <table className="table">
          <thead><tr><th>Name</th><th>Email · phone</th><th>Role</th><th>Status</th><th>Last login</th><th /></tr></thead>
          <tbody>
            {(data?.users || []).map((u) => (
              <tr key={u.id}>
                <td><strong>{u.fullName}</strong></td>
                <td>{u.email}<br /><small className="muted">{u.phone || ''}</small></td>
                <td>{ROLE_LABEL[u.role]}</td>
                <td>
                  <span className={`status ${u.isActive ? 'ok' : 'denied'}`}>{u.isActive ? 'Active' : 'Suspended'}</span>
                  {u.suspendedReason && <><br /><small className="muted">“{u.suspendedReason}”</small></>}
                </td>
                <td>{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</td>
                <td className="num">
                  {u.id === me ? <small className="muted">You</small> : suspending === u.id ? (
                    <span className="inline-form">
                      <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" aria-label={`Reason for suspending ${u.fullName}`} autoFocus />
                      <button type="button" className="btn btn-danger" disabled={reason.trim().length < 5} onClick={() => change(u, false)}>Suspend</button>
                      <button type="button" className="link-btn" onClick={() => setSuspending(null)}>Cancel</button>
                    </span>
                  ) : u.isActive ? (
                    <button type="button" className="btn btn-danger-outline" onClick={() => { setSuspending(u.id); setReason(''); }}>Suspend…</button>
                  ) : (
                    <button type="button" className="btn btn-ok" onClick={() => change(u, true)}>Reactivate</button>
                  )}
                </td>
              </tr>
            ))}
            {data && data.users.length === 0 && <tr><td colSpan="6" className="muted">No users match.</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}
