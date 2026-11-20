import useApi from '../components/useApi.js';
import Stat from '../components/Stat.jsx';
import AccessCheck from '../components/AccessCheck.jsx';

export default function CustomerHome({ token }) {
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
      <section className="card info">
        <h3>Plan a new move</h3>
        <p className="muted">The instant estimate (C4–C6) is built in Sprint 2.</p>
      </section>
      <AccessCheck token={token} />
    </>
  );
}
