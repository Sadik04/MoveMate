// Dashboard layout: dark sidebar + top bar (matches wireframes A1–A5 and S1–S4).

const NAV = {
  admin: [['Overview', 'S1'], ['Verification', 'Sprint 6'], ['Users', 'Sprint 6'], ['Reports', 'Sprint 6']],
  agency_staff: [['Dashboard', 'A1'], ['Requests', 'Sprint 3'], ['Assign', 'Sprint 4'], ['Fleet & Crew', 'Sprint 4'], ['Profile', 'Sprint 4']],
  customer: [['Home', 'C3'], ['Bookings', 'Sprint 3'], ['Track', 'Sprint 5']],
  driver: [['My jobs', 'D1'], ['Navigation', 'Sprint 5'], ['Status', 'Sprint 5']],
};

export const ROLE_LABEL = {
  admin: 'Super Admin',
  agency_staff: 'Agency Staff',
  customer: 'Customer',
  driver: 'Driver',
};

export default function Shell({ user, onLogout, children }) {
  const items = NAV[user.role] || [];
  const initials = user.fullName.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <img src="/logo.png" alt="MoveMate" />
        </div>
        <nav>
          {items.map(([label, tag], i) => (
            <div key={label} className={`nav-item${i === 0 ? ' active' : ''}`} aria-current={i === 0 ? 'page' : undefined}>
              <span>{label}</span>
              {i !== 0 && <small>{tag}</small>}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">Sprint 1 build</div>
      </aside>

      <div className="main">
        <header className="topbar">
          <span className="role-pill">{ROLE_LABEL[user.role]}</span>
          <div className="user-chip">
            <span className="avatar">{initials}</span>
            <div>
              <strong>{user.fullName}</strong>
              <small>{user.email}</small>
            </div>
            <button type="button" className="btn btn-ghost" onClick={onLogout}>Log out</button>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
