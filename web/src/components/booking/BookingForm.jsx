import { useEffect, useState } from 'react';
import { createBooking, getTimeSlots } from '../../api.js';
import { taka, prettyDate } from '../../format.js';

// Screen C7 - Booking details (PB-05). Customers only; the price comes from the server.
export default function BookingForm({ flow, session, onBooked, onBack }) {
  const e = flow.estimate;
  const a = flow.selected;
  const [slots, setSlots] = useState([]);
  const [form, setForm] = useState({
    moveTime: '09:00',
    pickupAddress: e.pickup.address && e.pickup.address !== e.pickup.areaName ? `${e.pickup.address}, ${e.pickup.areaName}` : '',
    dropoffAddress: e.dropoff.address && e.dropoff.address !== e.dropoff.areaName ? `${e.dropoff.address}, ${e.dropoff.areaName}` : '',
    contactPhone: session.user.phone ? session.user.phone.replace('+880', '0') : '',
    notes: '',
  });
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (ev) => {
    setForm((f) => ({ ...f, [k]: ev.target.value }));
    setFields((f) => ({ ...f, [k]: undefined }));
  };
  const advance = Math.round((a.price * 0.2) / 10) * 10;

  useEffect(() => {
    getTimeSlots().then((r) => setSlots(r.timeSlots)).catch(() => setSlots(['09:00']));
  }, []);

  async function submit(ev) {
    ev.preventDefault();
    setBusy(true);
    setError('');
    setFields({});
    try {
      const { booking } = await createBooking(
        { ...form, estimateId: e.id, agencyId: a.id, moveDate: flow.moveDate },
        session.token,
      );
      onBooked(booking);
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
      setBusy(false);
    }
  }

  const field = (key, label, input) => (
    <label className="field">
      <span>{label}</span>
      {input}
      {fields[key] && <small className="field-error">{fields[key]}</small>}
    </label>
  );

  return (
    <form className="card estimate-card" onSubmit={submit} noValidate>
      <div className="card-head">
        <div>
          <h2>Confirm booking</h2>
          <p className="muted">Screen C7 · {a.name} · {prettyDate(flow.moveDate)}</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onBack}>Choose another mover</button>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}

      <div className="book-summary">
        <div><span>Mover</span><strong>{a.name}</strong><small>★ {a.rating.toFixed(1)} · Verified</small></div>
        <div><span>Vehicle &amp; crew</span><strong>{e.vehicle.count > 1 ? `${e.vehicle.count} × ` : ''}{e.vehicle.label}</strong><small>{e.crew.size} packers · {e.loadM3} m³</small></div>
        <div><span>Route</span><strong>{e.pickup.areaName} → {e.dropoff.areaName}</strong><small>{e.route.distanceKm} km</small></div>
      </div>

      <div className="two-col">
        {field('moveDate', 'Move date', <input value={prettyDate(flow.moveDate)} disabled />)}
        {field('moveTime', 'Start time', (
          <select value={form.moveTime} onChange={set('moveTime')} aria-invalid={Boolean(fields.moveTime)}>
            {slots.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        ))}
      </div>
      {field('pickupAddress', `Pickup address (${e.pickup.areaName})`, (
        <input value={form.pickupAddress} onChange={set('pickupAddress')} placeholder="House 12, Road 5, Dhanmondi" aria-invalid={Boolean(fields.pickupAddress)} />
      ))}
      {field('dropoffAddress', `Drop-off address (${e.dropoff.areaName})`, (
        <input value={form.dropoffAddress} onChange={set('dropoffAddress')} placeholder="Block C, Road 4, Gulshan 1" aria-invalid={Boolean(fields.dropoffAddress)} />
      ))}
      <div className="two-col">
        {field('contactPhone', 'Contact number', (
          <input type="tel" value={form.contactPhone} onChange={set('contactPhone')} placeholder="017XXXXXXXX" aria-invalid={Boolean(fields.contactPhone)} />
        ))}
        {field('notes', 'Notes for the mover (optional)', (
          <input value={form.notes} onChange={set('notes')} placeholder="Narrow stairs, call on arrival…" />
        ))}
      </div>

      <table className="table breakdown">
        <tbody>
          <tr><td>Moving fare ({a.name})</td><td className="num">{taka(a.price)}</td></tr>
          <tr><td>Advance now (20%)</td><td className="num">{taka(advance)}</td></tr>
          <tr className="total"><td>Pay on moving day</td><td className="num">{taka(a.price - advance)}</td></tr>
        </tbody>
      </table>

      <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
        {busy ? 'Booking…' : 'Confirm & continue to payment'}
      </button>
    </form>
  );
}
