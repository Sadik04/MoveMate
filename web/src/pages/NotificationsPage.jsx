import { useCallback, useState } from 'react';
import { getNotifications, readAllNotifications, readNotification } from '../api.js';
import { timeAgo } from '../format.js';
import { useLiveRefresh } from '../components/live/LiveContext.jsx';
import { desktopAlertsOn, desktopAlertsSupported, enableDesktopAlerts } from '../push.js';

// Screen C11 - Notifications (PB-12): history with unread dots, mark one or all as read,
// and switch on desktop / push notifications for this browser.
export default function NotificationsPage({ token }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [pushState, setPushState] = useState(desktopAlertsOn() ? 'on' : 'off');

  const load = useCallback(async () => {
    try {
      setData(await getNotifications(token));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [token]);
  useLiveRefresh(load, { types: ['notification', 'read'] });

  async function open(n) {
    if (n.isRead) return;
    setData((d) => ({ unread: Math.max(0, d.unread - 1), notifications: d.notifications.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)) }));
    await readNotification(n.id, token).catch(() => load());
  }

  async function enable() {
    const result = await enableDesktopAlerts(token);
    setPushState(result === 'fcm' ? 'fcm' : result === 'browser' ? 'on' : result);
  }

  return (
    <>
      <div className="page-head row-between">
        <div>
          <h1>Notifications</h1>
          <p className="muted">Screen C11 · Requests, payments, assignments and transit updates arrive here instantly.</p>
        </div>
        {data?.unread > 0 && (
          <button type="button" className="btn btn-secondary" onClick={async () => { await readAllNotifications(token); load(); }}>Mark all as read</button>
        )}
      </div>
      {error && <div className="alert">{error}</div>}

      {desktopAlertsSupported() && (
        <section className="card push-card">
          <div>
            <strong>Desktop notifications</strong>
            <p className="muted small">
              {pushState === 'fcm' && 'On · Firebase push notifications reach this browser even when MoveMate is closed.'}
              {pushState === 'on' && 'On · you get a pop-up for each update while MoveMate is open in another tab.'}
              {pushState === 'off' && 'Get a pop-up on this computer for every update.'}
              {pushState === 'denied' && 'Blocked in this browser. Allow notifications for this site in the browser settings.'}
            </p>
          </div>
          {pushState !== 'fcm' && pushState !== 'denied' && (
            <button type="button" className="btn btn-primary" onClick={enable}>{pushState === 'on' ? 'Check Firebase push' : 'Turn on'}</button>
          )}
        </section>
      )}

      <section className="card">
        {data && data.notifications.length === 0 && <p className="muted">No notifications yet.</p>}
        <ul className="notif-list">
          {(data?.notifications || []).map((n) => (
            <li key={n.id}>
              <button type="button" className={n.isRead ? '' : 'unread'} onClick={() => open(n)}>
                <span className="unread-dot" aria-label={n.isRead ? 'Read' : 'Unread'} />
                <span className="notif-text">
                  <strong>{n.title}</strong>
                  <span>{n.message}</span>
                </span>
                <small>{timeAgo(n.createdAt)}</small>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
