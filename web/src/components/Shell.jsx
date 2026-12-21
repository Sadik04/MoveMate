// Dashboard layout: dark sidebar + top bar (matches wireframes A1–A5 and S1–S4).
import { useCallback, useEffect, useState } from 'react';
import { getNotifications } from '../api.js';
import { useLive, useLiveRefresh } from './live/LiveContext.jsx';

// Items with a `view` are clickable; the others show the sprint they arrive in.
const NAV = {
  admin: [{ label: 'Overview', view: 'home' }, { label: 'Verification', view: 'verify' }, { label: 'Users', view: 'users' }, { label: 'Reports', view: 'reports' }, { label: 'Notifications', view: 'notifications' }, { label: 'My profile', view: 'account' }],
  agency_staff: [{ label: 'Dashboard', view: 'home' }, { label: 'Requests', view: 'requests' }, { label: 'Assign', view: 'assign' }, { label: 'Fleet & Crew', view: 'fleet' }, { label: 'Agency profile', view: 'profile' }, { label: 'Notifications', view: 'notifications' }, { label: 'My profile', view: 'account' }],
  customer: [{ label: 'Home', view: 'home' }, { label: 'New estimate', view: 'estimate' }, { label: 'My bookings', view: 'bookings' }, { label: 'Track', view: 'track' }, { label: 'Notifications', view: 'notifications' }, { label: 'My profile', view: 'account' }],
  driver: [{ label: 'My jobs', view: 'home' }, { label: 'Active job', view: 'job' }, { label: 'Notifications', view: 'notifications' }, { label: 'My profile', view: 'account' }],
};

export const ROLE_LABEL = {
  admin: 'Super Admin',
  agency_staff: 'Agency Staff',
  customer: 'Customer',
  driver: 'Driver',
};

export default function Shell({ user, token, onLogout, activeView = 'home', onNavigate, children }) {
  const items = NAV[user.role] || [];
  const initials = user.fullName.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const [unread, setUnread] = useState(0);
  const [toast, setToast] = useState(null);

  const loadCount = useCallback(() => {
    getNotifications(token).then((n) => setUnread(n.unread)).catch(() => {});
  }, [token]);
  const connected = useLiveRefresh(loadCount, { types: ['notification', 'read'], every: 30000 });

  // Pop-up for each new notification (PB-12: delivered within 5 seconds).
  useLive((type, data) => { if (type === 'notification') setToast({ ...data, key: Date.now() }); });
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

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
                {item.view === 'notifications' && unread > 0 && <small className="nav-count">{unread}</small>}
              </button>
            ) : (
              <div key={item.label} className="nav-item disabled"><span>{item.label}</span><small>{item.tag}</small></div>
            );
          })}
        </nav>
        <div className="sidebar-foot">Release 1.3 · Sprint 6</div>
      </aside>

      <div className="main">
        <header className="topbar">
          <span className="role-pill">{ROLE_LABEL[user.role]}</span>
          <div className="user-chip">
            <span className={`live-dot${connected ? ' on' : ''}`} title={connected ? 'Live updates on' : 'Reconnecting…'} />
            <button type="button" className="bell" aria-label={`Notifications (${unread} unread)`} onClick={() => onNavigate?.('notifications')}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3a1.5 1.5 0 0 0-3 0v1.16A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z" /></svg>
              {unread > 0 && <span className="bell-count">{unread > 9 ? '9+' : unread}</span>}
            </button>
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

      {toast && (
        <button key={toast.key} type="button" className="toast" role="status" onClick={() => { setToast(null); onNavigate?.('notifications'); }}>
          <strong>{toast.title}</strong>
          <span>{toast.message}</span>
        </button>
      )}
    </div>
  );
}
