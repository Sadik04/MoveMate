import { useCallback, useState } from 'react';
import { api } from '../api.js';
import { prettyDate } from '../format.js';
import Stat from '../components/Stat.jsx';
import AccessCheck from '../components/AccessCheck.jsx';
import StageBadge from '../components/booking/StageBadge.jsx';
import TransitStepper from '../components/live/TransitStepper.jsx';
import { useLiveRefresh } from '../components/live/LiveContext.jsx';

// Screen C3 - Home with an active-booking card whose status updates live (PB-10, PB-12).
export default function CustomerHome({ token, onStartEstimate, onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    api('/api/customer/home', { token }).then((d) => { setData(d); setError(null); }).catch(setError);
  }, [token]);
  useLiveRefresh(load);
  const b = data?.activeBooking;

  return (
    <>
      <div className="page-head">
        <h1>{data ? data.greeting : 'Home'}</h1>
        <p className="muted">Screen C3 · Customers mainly use the MoveMate mobile app</p>
      </div>
      {error && <div className="alert">{error.message}</div>}

      {b && (
        <section className={`card active-booking${b.trackingActive ? ' live' : ''}`}>
          <div className="booking-top">
            <div>
              <span className="eyebrow">{b.trackingActive ? 'On the road now' : 'Your next move'}</span>
              <h3>{b.bookingNo} · {b.agency.name}</h3>
              <p className="muted">{prettyDate(b.moveDate)} at {b.moveTime} · {b.pickup.areaName} → {b.dropoff.areaName}</p>
            </div>
            <StageBadge stage={b.stage} />
          </div>
          {b.transit && <TransitStepper status={b.status} />}
          {b.assignment?.driver && <p className="muted small">Truck {b.assignment.vehicle.plateNo} · Driver {b.assignment.driver.name} · {b.assignment.driver.phone}</p>}
          <div className="actions">
            {b.trackingActive && <button type="button" className="btn btn-primary" onClick={() => onNavigate('track', { bookingId: b.id })}>Track live</button>}
            <button type="button" className="btn btn-secondary" onClick={() => onNavigate('bookings')}>Booking details</button>
          </div>
        </section>
      )}

      <div className="stats">
        <Stat label="Active bookings" value={data ? data.activeBookings : '…'} />
        <Stat label="All bookings" value={data ? data.totalBookings : '…'} tone="green" />
      </div>
      {!b && <button type="button" className="btn btn-secondary fit" onClick={() => onNavigate('bookings')}>View my bookings</button>}
      <section className="card plan-card">
        <div>
          <h3>Plan a new move</h3>
          <p>Get a price in under 5 seconds, then pick a verified mover.</p>
        </div>
        <button type="button" className="btn btn-light" onClick={onStartEstimate}>Start estimate</button>
      </section>
      <AccessCheck token={token} />
    </>
  );
}
