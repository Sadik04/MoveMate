import { useState } from 'react';

// Screen C4 - Move details (PB-02). No login needed.
export const EMPTY_DETAILS = {
  pickupArea: '', pickupAddress: '', pickupFloor: 0, pickupHasLift: false,
  dropoffArea: '', dropoffAddress: '', dropoffFloor: 0, dropoffHasLift: false,
  homeType: '', heavyItems: {},
};

function Place({ prefix, title, details, setDetails, areas, fields }) {
  const set = (key, value) => setDetails((d) => ({ ...d, [`${prefix}${key}`]: value }));
  return (
    <fieldset className="place">
      <legend>{title}</legend>
      <label className="field">
        <span>Area</span>
        <select value={details[`${prefix}Area`]} onChange={(e) => set('Area', e.target.value)} aria-invalid={Boolean(fields[`${prefix}Area`])}>
          <option value="">Choose an area…</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        {fields[`${prefix}Area`] && <small className="field-error">{fields[`${prefix}Area`]}</small>}
      </label>
      <label className="field">
        <span>House / road (optional)</span>
        <input value={details[`${prefix}Address`]} onChange={(e) => set('Address', e.target.value)} placeholder="House 12, Road 5" />
      </label>
      <div className="floor-row">
        <label className="field">
          <span>Floor</span>
          <input type="number" min="0" max="30" value={details[`${prefix}Floor`]}
            onChange={(e) => set('Floor', e.target.value === '' ? '' : Number(e.target.value))}
            aria-invalid={Boolean(fields[`${prefix}Floor`])} />
        </label>
        <label className="check">
          <input type="checkbox" checked={details[`${prefix}HasLift`]} onChange={(e) => set('HasLift', e.target.checked)} />
          Lift available
        </label>
      </div>
      {fields[`${prefix}Floor`] && <small className="field-error">{fields[`${prefix}Floor`]}</small>}
    </fieldset>
  );
}

export default function MoveDetails({ catalog, details, setDetails, onSubmit, busy, error, fields }) {
  const [showHint, setShowHint] = useState(false);
  const setQty = (id, delta) =>
    setDetails((d) => {
      const qty = Math.max(0, Math.min(10, (d.heavyItems[id] || 0) + delta));
      return { ...d, heavyItems: { ...d.heavyItems, [id]: qty } };
    });

  return (
    <form className="card estimate-card" onSubmit={(e) => { e.preventDefault(); onSubmit(); }} noValidate>
      <div className="card-head">
        <div>
          <h2>Move details</h2>
          <p className="muted">Screen C4 · Takes under a minute. No account needed.</p>
        </div>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}

      <div className="two-col places">
        <Place prefix="pickup" title="Pickup" details={details} setDetails={setDetails} areas={catalog.areas} fields={fields} />
        <Place prefix="dropoff" title="Drop-off" details={details} setDetails={setDetails} areas={catalog.areas} fields={fields} />
      </div>

      <h3 className="section-title">Home size</h3>
      <div className="home-grid" role="radiogroup" aria-label="Home size">
        {catalog.homeTypes.map((h) => (
          <button key={h.id} type="button" role="radio" aria-checked={details.homeType === h.id}
            className={`home-option${details.homeType === h.id ? ' selected' : ''}`}
            onClick={() => setDetails((d) => ({ ...d, homeType: h.id }))}>
            <strong>{h.label}</strong>
            <small>~{h.baseLoadM3} m³</small>
          </button>
        ))}
      </div>
      {fields.homeType && <small className="field-error">{fields.homeType}</small>}

      <h3 className="section-title">
        Heavy items
        <button type="button" className="link-btn" onClick={() => setShowHint((s) => !s)}>Why?</button>
      </h3>
      {showHint && <p className="muted small">Heavy items add volume and need extra hands, so they change the truck size, crew and price.</p>}
      <div className="items-grid">
        {catalog.heavyItems.map((item) => {
          const qty = details.heavyItems[item.id] || 0;
          return (
            <div key={item.id} className={`item${qty ? ' on' : ''}`}>
              <div>
                <strong>{item.label}</strong>
                <small>{item.volumeM3} m³ each</small>
              </div>
              <div className="stepper">
                <button type="button" onClick={() => setQty(item.id, -1)} disabled={!qty} aria-label={`Remove ${item.label}`}>−</button>
                <span aria-live="polite">{qty}</span>
                <button type="button" onClick={() => setQty(item.id, 1)} aria-label={`Add ${item.label}`}>+</button>
              </div>
            </div>
          );
        })}
      </div>
      {fields.heavyItems && <small className="field-error">{fields.heavyItems}</small>}

      <button type="submit" className="btn btn-orange btn-block btn-lg" disabled={busy}>
        {busy ? 'Calculating…' : 'Calculate estimate'}
      </button>
    </form>
  );
}
