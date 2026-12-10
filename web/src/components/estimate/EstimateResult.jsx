import { useState } from 'react';
import { taka, dhakaDate } from '../../format.js';

// Screen C5 - Instant estimate (PB-02 price range + breakdown, PB-03 vehicle & crew + reason)
export default function EstimateResult({ estimate, moveDate, setMoveDate, onFindMovers, onEdit, busy, dateError }) {
  const [showBreakdown, setShowBreakdown] = useState(false);
  const e = estimate;
  const vehicle = `${e.vehicle.count > 1 ? `${e.vehicle.count} × ` : ''}${e.vehicle.label}`;

  return (
    <section className="card estimate-card">
      <div className="card-head">
        <div>
          <h2>Your estimate</h2>
          <p className="muted">Screen C5 · {e.pickup.areaName} → {e.dropoff.areaName}</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onEdit}>Edit details</button>
      </div>

      <div className="price-hero">
        <span>Estimated price</span>
        <strong>{taka(e.price.min)} – {taka(e.price.max)}</strong>
        <small>
          {e.route.distanceKm} km · about {e.route.durationMin} min drive · {e.homeType.label} · {e.loadM3} m³
          {e.route.source === 'google' ? ' · route from Google Maps' : ' · distance estimated'}
        </small>
        <button type="button" className="link-btn light" onClick={() => setShowBreakdown((s) => !s)}>
          {showBreakdown ? 'Hide price breakdown' : 'View price breakdown ›'}
        </button>
      </div>

      {showBreakdown && (
        <table className="table breakdown">
          <tbody>
            {e.breakdown.map((l) => (
              <tr key={l.key}><td>{l.label}</td><td className="num">{taka(l.amount)}</td></tr>
            ))}
            <tr className="total"><td>Subtotal (range is −8% to +12% of this)</td><td className="num">{taka(e.breakdown.reduce((s, l) => s + l.amount, 0))}</td></tr>
          </tbody>
        </table>
      )}

      <div className="reco">
        <div><span>Vehicle</span><strong>{vehicle}</strong></div>
        <div><span>Crew</span><strong>{e.crew.size} packers</strong></div>
        <div><span>Load</span><strong>{e.loadM3} m³</strong></div>
      </div>
      <div className="why">
        <strong>Why this recommendation?</strong>
        <ul>{e.reason.map((r) => <li key={r}>{r}</li>)}</ul>
      </div>

      <div className="find-row">
        <label className="field">
          <span>Move date</span>
          <input type="date" value={moveDate} min={dhakaDate(0)} max={dhakaDate(180)}
            onChange={(ev) => setMoveDate(ev.target.value)} aria-invalid={Boolean(dateError)} />
          {dateError && <small className="field-error">{dateError}</small>}
        </label>
        <button type="button" className="btn btn-primary btn-lg" onClick={onFindMovers} disabled={busy}>
          {busy ? 'Finding movers…' : 'Find movers'}
        </button>
      </div>
      {'computedInMs' in e && <p className="muted small">Calculated in {e.computedInMs} ms.</p>}
    </section>
  );
}
