import useApi from '../components/useApi.js';
import Stat from '../components/Stat.jsx';
import AccessCheck from '../components/AccessCheck.jsx';
import { ROLE_LABEL } from '../components/Shell.jsx';

export default function AdminHome({ token }) {
  const overview = useApi('/api/admin/overview', token);
  const users = useApi('/api/admin/users', token);
  const o = overview.data;

  return (
    <>
      <div className="page-head">
        <h1>System overview</h1>
        <p className="muted">Screen S1 · Super Admin</p>
      </div>
      {overview.error && <div className="alert">{overview.error.message}</div>}
      <div className="stats">
        <Stat label="Total users" value={o ? o.totalUsers : '…'} />
        <Stat label="Customers" value={o ? o.usersByRole.customer : '…'} tone="green" />
        <Stat label="Agency staff" value={o ? o.usersByRole.agency_staff : '…'} tone="orange" />
        <Stat label="Pending verifications" value={o ? o.pendingVerification.agencies + o.pendingVerification.drivers : '…'} tone="purple" />
      </div>

      <section className="card">
        <div className="card-head"><h3>Users</h3><span className="muted">Screen S3 (preview)</span></div>
        {users.error && <div className="alert">{users.error.message}</div>}
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Joined</th></tr></thead>
          <tbody>
            {(users.data?.users || []).map((u) => (
              <tr key={u.id}>
                <td><strong>{u.fullName}</strong></td>
                <td>{u.email}</td>
                <td>{ROLE_LABEL[u.role]}</td>
                <td><span className={`status ${u.isActive ? 'ok' : 'denied'}`}>{u.isActive ? 'Active' : 'Suspended'}</span></td>
                <td>{new Date(u.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
            {users.loading && <tr><td colSpan="5" className="muted">Loading…</td></tr>}
          </tbody>
        </table>
      </section>

      <AccessCheck token={token} />
    </>
  );
}
