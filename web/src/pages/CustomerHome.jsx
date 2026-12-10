import useApi from '../components/useApi.js';
import Stat from '../components/Stat.jsx';
import AccessCheck from '../components/AccessCheck.jsx';

export default function CustomerHome({ token, onStartEstimate, onNavigate }) {
  const { data, error } = useApi('/api/customer/home', token);
  return (
    <>
      <div className="page-head">
        <h1>{data ? data.greeting : 'Home'}</h1>
        <p className="muted">Screen C3 · Customers mainly use the MoveMate mobile app</p>
      </div>
      {error && <div className="alert">{error.message}</div>}
      <div className="stats">
        <Stat label="Active bookings" value={data ? data.activeBookings : '…'} />
        <Stat label="All bookings" value={data ? data.totalBookings : '…'} tone="green" />
      </div>
      <button type="button" className="btn btn-secondary fit" onClick={() => onNavigate('bookings')}>View my bookings</button>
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
