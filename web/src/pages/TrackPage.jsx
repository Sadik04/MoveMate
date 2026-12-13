import { useCallback, useEffect, useState } from 'react';
import { getMyBookings, getTracking } from '../api.js';
import { ETA_SOURCE, dhakaClock, prettyDate, secondsAgo } from '../format.js';
import { useLive } from '../components/live/LiveContext.jsx';
import LiveMap from '../components/map/LiveMap.jsx';
import TransitStepper from '../components/live/TransitStepper.jsx';

// Screen C9 - Live tracking (PB-11): map, truck marker, ETA, 4-step stepper, driver card.
// The truck moves as soon as the driver's phone sends a position (live event),
// and the screen also refreshes every 8 s (requirement: 5–10 s).
export default function TrackPage({ token, role, bookingId: initialId, onNavigate }) {
  const [bookingId, setBookingId] = useState(initialId || null);
  const [choices, setChoices] = useState(null);
  const [tracking, setTracking] = useState(null);
  const [blocked, setBlocked] = useState(null); // message when tracking is not available
  const [error, setError] = useState('');
  const [, tick] = useState(0);

  // Customer opened "Track" from the menu: find their move(s) on the road.
  useEffect(() => {
    if (initialId || role !== 'customer') return;
    getMyBookings(token).then(({ bookings }) => {
      const live = bookings.filter((b) => b.trackingActive);
      setChoices({ live, next: bookings.find((b) => ['accepted', 'awaiting_agency'].includes(b.stage)) });
      if (live[0]) setBookingId(live[0].id);
    }).catch((err) => setError(err.message));
  }, [initialId, role, token]);

  const load = useCallback(async () => {
    if (!bookingId) return;
    try {
      const { tracking: t } = await getTracking(bookingId, token);
      setTracking(t);
      setBlocked(null);
      setError('');
    } catch (err) {
      if (err.status === 409) { setBlocked(err.body); setTracking(null); } else setError(err.message);
    }
  }, [bookingId, token]);

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    const clock = setInterval(() => tick((n) => n + 1), 1000);
    return () => { clearInterval(t); clearInterval(clock); };
  }, [load]);

  // Live: move the truck straight away; reload on status changes.
  const connected = useLive((type, data) => {
    if (data?.bookingId !== bookingId) return;
    if (type === 'tracking') {
      setTracking((t) => (t ? {
        ...t,
        truck: {
          ...(t.truck || {}), lat: data.lat, lng: data.lng, updatedAt: data.at,
          heading: data.heading, speedKmh: data.speedKmh, accuracyM: data.accuracyM, gpsSource: data.gpsSource,
        },
        route: 'polyline' in data ? (data.polyline ? { polyline: data.polyline, source: 'google' } : null) : t.route,
        target: data.target,
        eta: { ...(t.eta || {}), minutes: data.etaMin, distanceKm: data.distanceKm, source: data.source, updatedAt: data.at,
          arriveBy: data.etaMin !== null ? new Date(Date.now() + data.etaMin * 60000).toISOString() : null },
      } : t));
    } else if (type === 'booking' || type === 'notification') load();
  });

  const head = (
    <div className="page-head row-between">
      <div>
        <h1>Live tracking{tracking ? ` · ${tracking.bookingNo}` : ''}</h1>
        <p className="muted">Screen C9 · <span className={`live-dot${connected ? ' on' : ''}`} /> {connected ? 'Live' : 'Reconnecting…'}</p>
      </div>
      {role === 'agency_staff' && <button type="button" className="btn btn-secondary" onClick={() => onNavigate('home')}>Back to dashboard</button>}
    </div>
  );

  if (!bookingId) {
    return (
      <>
        {head}
        {error && <div className="alert">{error}</div>}
        <section className="card empty">
          <strong>No move on the road right now.</strong>
          <p className="muted">Tracking starts when your driver accepts the job and sets off.{choices?.next ? ` Next move: ${choices.next.bookingNo} on ${prettyDate(choices.next.moveDate)}.` : ''}</p>
          <button type="button" className="btn btn-secondary fit" onClick={() => onNavigate('bookings')}>My bookings</button>
        </section>
      </>
    );
  }

  const t = tracking;
  const target = t && (t.target === 'dropoff' ? t.dropoff : t.pickup);
  const ago = secondsAgo(t?.truck?.updatedAt);
  let etaHeadline = '';
  if (t?.eta) {
    if (t.status === 'arrived_at_pickup') etaHeadline = 'Truck is at the pickup · loading';
    else if (t.eta.minutes === 0) etaHeadline = t.target === 'dropoff' ? 'Arriving at the drop-off now' : 'Arriving at the pickup now';
    else if (t.eta.minutes !== null) etaHeadline = `${t.eta.minutes} min to ${t.target === 'dropoff' ? 'drop-off' : 'pickup'}`;
  }

  return (
    <>
      {head}
      {error && <div className="alert">{error}</div>}
      {choices?.live?.length > 1 && (
        <div className="sort-chips">
          {choices.live.map((b) => (
            <button key={b.id} type="button" className={`chip${b.id === bookingId ? ' chip-on' : ''}`} onClick={() => setBookingId(b.id)}>{b.bookingNo}</button>
          ))}
        </div>
      )}
      {blocked && (
        <section className="card empty">
          <strong>{blocked.code === 'completed' ? 'This move is completed.' : 'Tracking has not started yet.'}</strong>
          <p className="muted">{blocked.message}</p>
        </section>
      )}
      {t && (
        <div className="track-grid">
          <section className="card map-card">
            <LiveMap
              token={token}
              height={440}
              pickup={t.pickup}
              dropoff={t.dropoff}
              truck={t.truck}
              target={target}
              routePolyline={t.route?.polyline}
              showRouteToTarget={t.status !== 'arrived_at_pickup'}
            />
          </section>
          <aside className="track-side">
            <section className="card eta-card">
              <span className="eyebrow">ETA</span>
              <strong className="eta-big">{etaHeadline || 'Waiting for GPS…'}</strong>
              {t.eta?.arriveBy && t.eta.minutes > 0 && <p>Arrives around <b>{dhakaClock(t.eta.arriveBy)}</b> · {t.eta.distanceKm} km away</p>}
              <p className="muted small">
                {t.eta?.source && ETA_SOURCE[t.eta.source]}
                {ago !== null && ` · GPS updated ${ago < 5 ? 'just now' : `${ago} s ago`}`}
              </p>
              {t.truck && (
                <div className="gps-facts">
                  {t.truck.speedKmh !== null && t.truck.speedKmh !== undefined && <span>🚚 {Math.round(t.truck.speedKmh)} km/h</span>}
                  {t.truck.accuracyM ? <span>📍 GPS ±{t.truck.accuracyM} m</span> : null}
                  <span>{t.truck.gpsSource === 'demo' ? 'Demo position' : t.truck.gpsSource === 'device' ? 'Driver’s phone GPS' : 'Last known position'}</span>
                </div>
              )}
              {ago !== null && ago > 30 && t.status !== 'arrived_at_pickup' && (
                <p className="warn-note">No GPS from the driver for {ago < 120 ? `${ago} s` : `${Math.round(ago / 60)} min`} (weak signal or app closed). Showing the last known position.</p>
              )}
            </section>
            <section className="card">
              <TransitStepper status={t.status} />
            </section>
            {t.driver && (
              <section className="card driver-card">
                <span className="avatar">{t.driver.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
                <div>
                  <strong>{t.driver.name}</strong>
                  <small>{t.truck?.plateNo || ''} · {t.agency.name}</small>
                </div>
                <a className="btn btn-ok" href={`tel:${t.driver.phone}`}>Call</a>
              </section>
            )}
            <p className="muted small">{t.pickup.address} → {t.dropoff.address}</p>
          </aside>
        </div>
      )}
    </>
  );
}
