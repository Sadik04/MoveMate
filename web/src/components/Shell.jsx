// Dashboard layout: dark sidebar + top bar (matches wireframes A1–A5 and S1–S4).

// Items with a `view` are clickable; the others show the sprint they arrive in.
const NAV = {
  admin: [{ label: 'Overview', view: 'home' }, { label: 'Verification', tag: 'Sprint 6' }, { label: 'Users', tag: 'Sprint 6' }, { label: 'Reports', tag: 'Sprint 6' }],
  agency_staff: [{ label: 'Dashboard', view: 'home' }, { label: 'Requests', view: 'requests' }, { label: 'Assign', tag: 'Sprint 4' }, { label: 'Fleet & Crew', tag: 'Sprint 4' }, { label: 'Profile', tag: 'Sprint 4' }],
  customer: [{ label: 'Home', view: 'home' }, { label: 'New estimate', view: 'estimate' }, { label: 'My bookings', view: 'bookings' }, { label: 'Track', tag: 'Sprint 5' }],
  driver: [{ label: 'My jobs', view: 'home' }, { label: 'Navigation', tag: 'Sprint 5' }, { label: 'Status', tag: 'Sprint 5' }],
};

export const ROLE_LABEL = {
  admin: 'Super Admin',
  agency_staff: 'Agency Staff',
  customer: 'Customer',
  driver: 'Driver',
};

export default function Shell({ user, onLogout, activeView = 'home', onNavigate, children }) {
  const items = NAV[user.role] || [];
  const initials = user.fullName.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <img src="/logo.png" alt="MoveMate" />
        </div>
        <nav>
          {items.map((item) => {
            const active = item.view === activeView;
            return item.view ? (
              <button key={item.label} type="button" className={`nav-item${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined} onClick={() => onNavigate?.(item.view)}>
                <span>{item.label}</span>
              </button>
            ) : (
              <div key={item.label} className="nav-item disabled"><span>{item.label}</span><small>{item.tag}</small></div>
            );
          })}
        </nav>
        <div className="sidebar-foot">Sprint 3 build</div>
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
