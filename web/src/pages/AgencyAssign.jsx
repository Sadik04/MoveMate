import { useCallback, useEffect, useState } from 'react';
import { assignVehicle, getAllocation, getRequests } from '../api.js';
import { taka, prettyDate } from '../format.js';

// Screen A3 - Assign nearest vehicle & driver (PB-09)
export default function AgencyAssign({ token }) {
  const [list, setList] = useState(null);
  const [view, setView] = useState('to_assign');
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setList(await getRequests(view, token));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [view, token]);

  useEffect(() => { load(); }, [load]);

  const bookings = (list?.requests || []).filter((b) => view === 'to_assign' || b.assignment?.driver);

  return (
    <>
      <div className="page-head">
        <h1>Assign vehicle &amp; driver</h1>
        <p className="muted">Screen A3 · Accepted, confirmed bookings that need a truck. Nearest truck first.</p>
      </div>
      {error && <div className="alert">{error}</div>}
      <div className="sort-chips">
        <button type="button" className={`chip${view === 'to_assign' ? ' chip-on' : ''}`} onClick={() => setView('to_assign')}>
          Needs a truck{list && view === 'to_assign' ? ` (${list.counts.to_assign})` : ''}
        </button>
        <button type="button" className={`chip${view === 'accepted' ? ' chip-on' : ''}`} onClick={() => setView('accepted')}>Assigned</button>
      </div>

      {list && bookings.length === 0 && (
        <section className="card empty">
          <strong>{view === 'to_assign' ? 'Nothing to assign right now.' : 'No assigned bookings yet.'}</strong>
          <p className="muted">Bookings appear here after you accept them and the customer has paid (or chose cash on delivery).</p>
        </section>
      )}

      <div className="booking-list">
        {bookings.map((b) => (
          <article key={b.id} className="card booking">
            <div className="booking-top">
              <div>
                <h3>{b.bookingNo} · {b.customer.name}</h3>
                <p className="muted">{prettyDate(b.moveDate)} at {b.moveTime} · {b.pickup.address} → {b.dropoff.address}</p>
              </div>
              {b.assignment?.driver
                ? <span className="status ok">{b.assignment.vehicle.plateNo} · {b.assignment.driver.name}{b.assignment.driverResponse === 'awaiting' ? ' · waiting for driver' : ''}</span>
                : <span className="status warn">{b.assignment ? 'Needs a driver' : 'Needs a truck'}</span>}
            </div>
            <div className="booking-facts">
              <div><span>Load</span><strong>{b.homeType} · {b.loadM3} m³</strong></div>
              <div><span>Recommended</span><strong>{b.vehicle?.label}</strong></div>
              <div><span>Crew</span><strong>{b.crewSize} packers</strong></div>
              <div><span>Price</span><strong>{taka(b.totalPrice)}</strong></div>
            </div>
            {b.assignment?.driverRejectReason && !b.assignment.driver && (
              <div className="alert">Driver declined: “{b.assignment.driverRejectReason}”. Choose another driver.</div>
            )}
            {openId === b.id
              ? <AllocationPanel booking={b} token={token} onClose={() => setOpenId(null)} onAssigned={() => { setOpenId(null); load(); }} />
              : b.status === 'confirmed' ? (
                <button type="button" className="btn btn-primary" onClick={() => setOpenId(b.id)}>
                  {b.assignment?.driver ? 'Change truck or driver' : 'Find nearest truck'}
                </button>
              ) : <p className="muted small">On the road ({b.transit?.label}). Truck and driver can no longer be changed.</p>}
          </article>
        ))}
      </div>
    </>
  );
}

function AllocationPanel({ booking, token, onClose, onAssigned }) {
  const [data, setData] = useState(null);
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getAllocation(booking.id, token)
      .then((d) => {
        setData(d);
        setVehicleId(booking.assignment?.vehicle.id || d.vehicles[0]?.id || '');
        setDriverId(booking.assignment?.driver?.id || d.drivers.find((x) => !x.busy)?.id || '');
      })
      .catch((err) => setError(err.message));
  }, [booking, token]);

  async function assign() {
    setBusy(true);
    setError('');
    try {
      await assignVehicle(booking.id, { vehicleId, driverId }, token);
      onAssigned();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (!data) return error ? <div className="alert">{error}</div> : <p className="muted">Finding the nearest trucks…</p>;
  const h = data.hidden;
  const hiddenText = [h.tooSmall && `${h.tooSmall} too small`, h.maintenance && `${h.maintenance} in maintenance`, h.busy && `${h.busy} booked that day`].filter(Boolean);

  return (
    <div className="alloc">
      <div className="alloc-head">
        <strong>Suitable trucks (capacity ≥ {data.neededCapacity} m³), nearest first</strong>
        <button type="button" className="link-btn" onClick={onClose}>Close</button>
      </div>
      {error && <div className="alert">{error}</div>}
      {data.vehicles.length === 0 && <div className="alert">No suitable truck is free that day. Free one up in Fleet &amp; Crew.</div>}
      <div className="alloc-list" role="radiogroup" aria-label="Vehicle">
        {data.vehicles.map((v) => (
          <button key={v.id} type="button" role="radio" aria-checked={vehicleId === v.id}
            className={`method${vehicleId === v.id ? ' selected' : ''}`} onClick={() => setVehicleId(v.id)}>
            <span className="radio-dot" />
            <span className="alloc-main">
              <strong>{v.plateNo} {v.nearest && <span className="badge-best">NEAREST</span>}</strong>
              <small>{v.label} · {v.capacityM3} m³ · {v.status === 'on_job' ? 'on a job now' : 'available'}</small>
            </span>
            <span className="alloc-eta">
              <strong>{v.etaMin} min</strong>
              <small>{v.distanceKm} km · {v.source === 'google' ? 'live traffic' : 'estimated'}</small>
            </span>
          </button>
        ))}
      </div>
      {hiddenText.length > 0 && <p className="muted small">Not shown: {hiddenText.join(', ')}.</p>}

      <label className="field">
        <span>Driver</span>
        <select value={driverId} onChange={(e) => setDriverId(e.target.value)}>
          <option value="">Choose a driver…</option>
          {data.drivers.map((d) => (
            <option key={d.id} value={d.id} disabled={d.busy}>
              {d.name} · {d.licenseNo}{d.busy ? ' · busy that day' : ''}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn btn-ok" disabled={!vehicleId || !driverId || busy} onClick={assign}>
        {busy ? 'Assigning…' : 'Assign & notify driver'}
      </button>
    </div>
  );
}
