import { useCallback, useEffect, useRef, useState } from 'react';
import { getDriverJob, getDriverJobs, sendLocation, setJobStatus } from '../api.js';
import { ETA_SOURCE, prettyDate, secondsAgo } from '../format.js';
import { useLive } from '../components/live/LiveContext.jsx';
import LiveMap from '../components/map/LiveMap.jsx';
import { bearing } from '../components/map/geo.js';
import { STEPS } from '../components/live/TransitStepper.jsx';

// Screens D2 (job details), D3 (route & navigation, live position every 5 s) and D4 (transit status).
const SEND_EVERY_MS = 5000;

/** Next demo position: a step along the straight line towards the target. */
export function demoStep(from, to) {
  const dLat = to.lat - from.lat;
  const dLng = to.lng - from.lng;
  const dist = Math.hypot(dLat, dLng);
  if (dist < 0.0012) return { lat: to.lat, lng: to.lng };
  const step = Math.min(dist, Math.max(0.003, dist * 0.22)); // ~300 m or 22% of the way
  return { lat: +(from.lat + (dLat / dist) * step).toFixed(6), lng: +(from.lng + (dLng / dist) * step).toFixed(6) };
}

export default function DriverJob({ token, jobId: initialId, onNavigate }) {
  const [jobId, setJobId] = useState(initialId || null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState('off'); // off | gps | demo
  const [lastSent, setLastSent] = useState(null);
  const [busy, setBusy] = useState(false);
  const [firstFix, setFirstFix] = useState(0);
  const position = useRef(null);   // position to send (demo walks from here)
  const gpsFix = useRef(null);     // latest real fix from this device
  const [, tick] = useState(0);

  // Opened from the menu: pick the job on the road (or the next accepted one).
  useEffect(() => {
    if (initialId) return;
    getDriverJobs(token).then(({ jobs }) => {
      const pick = jobs.find((j) => j.trackingActive) || jobs.find((j) => !j.needsResponse);
      if (pick) setJobId(pick.id);
      else setData({ none: true });
    }).catch((err) => setError(err.message));
  }, [initialId, token]);

  const load = useCallback(async () => {
    if (!jobId) return;
    try {
      const d = await getDriverJob(jobId, token);
      setData(d);
      if (!position.current && d.position) position.current = { lat: d.position.lat, lng: d.position.lng };
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [jobId, token]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    const clock = setInterval(() => tick((n) => n + 1), 1000);
    return () => { clearInterval(t); clearInterval(clock); };
  }, [load]);
  useLive((type, d) => { if (d?.bookingId === jobId && type !== 'tracking') load(); });

  const job = data?.job;
  const active = Boolean(job?.trackingActive);

  // Real GPS from this device's browser.
  useEffect(() => {
    if (sharing !== 'gps' || !navigator.geolocation) return undefined;
    gpsFix.current = null;
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const first = !gpsFix.current;
        gpsFix.current = {
          lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6),
          heading: Number.isFinite(p.coords.heading) ? p.coords.heading : null,
          speed: Number.isFinite(p.coords.speed) ? p.coords.speed : null, // m/s
          accuracy: p.coords.accuracy, source: 'device',
        };
        if (first) setFirstFix(Date.now()); // send the first real fix straight away
      },
      (err) => { setError(`GPS: ${err.message}. Try "Demo drive" instead.`); setSharing('off'); },
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 15000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [sharing]);

  // Send the position every 5 s while sharing (requirement: refresh every 5–10 s).
  useEffect(() => {
    if (sharing === 'off' || !active) return undefined;
    const send = async () => {
      if (sharing === 'demo' && position.current && job) {
        const target = job.status === 'in_transit' ? job.dropoff : job.pickup;
        const from = position.current;
        if (job.status !== 'arrived_at_pickup') {
          const next = demoStep(from, target);
          const moved = Math.hypot(next.lat - from.lat, next.lng - from.lng) > 0;
          position.current = { ...next, heading: moved ? bearing(from, next) : from.heading ?? null, speed: moved ? 8.3 : 0, accuracy: 5, source: 'demo' };
        }
      }
      if (sharing === 'gps') {
        if (!gpsFix.current) return; // wait for the first real GPS fix
        position.current = gpsFix.current;
      }
      if (!position.current) return;
      try {
        const r = await sendLocation(jobId, position.current, token);
        setLastSent((prev) => ({ at: new Date().toISOString(), eta: r.eta, pos: { ...position.current, ...r.gps }, route: r.eta.polyline ?? prev?.route ?? null }));
      } catch (err) {
        if (err.status === 409) setSharing('off');
        setError(err.message);
      }
    };
    send();
    const t = setInterval(send, SEND_EVERY_MS);
    return () => clearInterval(t);
  }, [sharing, active, job, jobId, token, firstFix]);

  useEffect(() => { if (job && !active) setSharing('off'); }, [job, active]);

  async function advance(status) {
    setBusy(true);
    setError('');
    try {
      const r = await setJobStatus(jobId, status, token);
      setData((d) => ({ ...d, job: r.job })); // show the new step at once
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      load();
    }
  }

  if (data?.none) {
    return (
      <>
        <div className="page-head"><h1>Active job</h1></div>
        <section className="card empty"><strong>No accepted job yet.</strong><p className="muted">Accept a dispatch in My jobs first.</p>
          <button type="button" className="btn btn-secondary fit" onClick={() => onNavigate('home')}>My jobs</button></section>
      </>
    );
  }
  if (!job) return error ? <div className="alert">{error}</div> : <p className="muted">Loading job…</p>;

  const t = data.tracking;
  const truck = lastSent?.pos || (t?.truck ? t.truck : data.position);
  const target = job.status === 'in_transit' ? job.dropoff : job.pickup;
  const eta = lastSent?.eta || (t?.eta ? { etaMin: t.eta.minutes, distanceKm: t.eta.distanceKm, source: t.eta.source } : null);
  const currentIdx = STEPS.findIndex(([k]) => k === job.status);
  const navUrl = `https://www.google.com/maps/dir/?api=1&destination=${target.lat},${target.lng}&travelmode=driving`;
  const ago = secondsAgo(lastSent?.at);

  return (
    <>
      <div className="page-head row-between">
        <div>
          <h1>{job.bookingNo} · {prettyDate(job.moveDate)} at {job.moveTime}</h1>
          <p className="muted">Screens D2–D4 · Job details, route and transit status</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => onNavigate('home')}>All jobs</button>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}

      <div className="track-grid">
        <section className="card map-card">
          {active && job.status !== 'arrived_at_pickup' && (
            <div className="turn-banner">
              <strong>Head to the {job.status === 'in_transit' ? 'drop-off' : 'pickup'}: {target.address}</strong>
              <span>
                {eta?.etaMin === 0 && `You are there — tap “${job.nextLabel}”`}
                {eta?.etaMin > 0 && `${eta.etaMin} min · ${eta.distanceKm} km · ${ETA_SOURCE[eta.source] || ''}`}
                {(eta?.etaMin === null || eta?.etaMin === undefined) && 'Calculating…'}
              </span>
              <a className="btn btn-light" href={navUrl} target="_blank" rel="noreferrer">Start navigation</a>
            </div>
          )}
          <LiveMap
            token={token}
            height={380}
            pickup={job.pickup}
            dropoff={job.dropoff}
            truck={truck ? { ...truck, plateNo: 'You', speedKmh: truck.speedKmh ?? (truck.speed != null ? truck.speed * 3.6 : null) } : null}
            target={target}
            routePolyline={lastSent?.route ?? t?.route?.polyline}
            showRouteToTarget={active && job.status !== 'arrived_at_pickup'}
          />
          {active && (
            <div className="share-row">
              <strong>Share my location</strong>
              <div className="sort-chips">
                <button type="button" className={`chip${sharing === 'gps' ? ' chip-on' : ''}`} onClick={() => setSharing(sharing === 'gps' ? 'off' : 'gps')}>Live GPS</button>
                <button type="button" className={`chip${sharing === 'demo' ? ' chip-on' : ''}`} onClick={() => setSharing(sharing === 'demo' ? 'off' : 'demo')}>Demo drive</button>
              </div>
              <span className="muted small">
                {sharing === 'gps' && !gpsFix.current ? 'Waiting for a GPS fix… (allow location access)' : sharing === 'off' ? 'Off — the customer sees your last position.' : `Sending every 5 s${ago !== null ? ` · last sent ${ago} s ago` : ''}${lastSent?.pos?.accuracy ? ` · ±${Math.round(lastSent.pos.accuracy)} m` : ''}`}
              </span>
            </div>
          )}
        </section>

        <aside className="track-side">
          <section className="card">
            <div className="card-head"><h3>Transit status</h3></div>
            <div className="status-buttons">
              {STEPS.map(([key, label], i) => {
                const done = i <= currentIdx;
                const next = key === job.nextStatus;
                return (
                  <button key={key} type="button" className={`status-btn${done ? ' done' : ''}${next ? ' next' : ''}`}
                    disabled={!next || busy} onClick={() => advance(key)}>
                    <span>{done ? '✓' : i + 1}</span>{label}
                  </button>
                );
              })}
            </div>
            {job.status === 'completed' && job.invoice && (
              <p className="ok-note">Completed · invoice {job.invoice.invoiceNo} created. Collect {job.invoice.balanceDue > 0 ? `৳${job.invoice.balanceDue.toLocaleString('en-US')}` : 'nothing'} from the customer.</p>
            )}
          </section>
          <section className="card job-details">
            <div><span>Pickup</span><strong>{job.pickup.address}</strong></div>
            <div><span>Drop-off</span><strong>{job.dropoff.address}</strong></div>
            <div><span>Load</span><strong>{job.homeType} · {job.loadM3} m³ · {job.crewSize} packers</strong></div>
            <div><span>Truck</span><strong>{job.vehiclePlate}</strong></div>
            {job.notes && <div><span>Notes</span><strong>{job.notes}</strong></div>}
          </section>
          <section className="card driver-card">
            <span className="avatar">{job.customer.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
            <div><strong>{job.customer.name}</strong><small>Customer · {job.customer.phone}</small></div>
            <a className="btn btn-ok" href={`tel:${job.customer.phone}`}>Call</a>
          </section>
        </aside>
      </div>
    </>
  );
}
