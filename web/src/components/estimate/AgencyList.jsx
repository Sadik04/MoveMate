import { taka, prettyDate } from '../../format.js';

// Screen C6 - Recommended movers (PB-04)
const SORTS = [['best', 'Best match'], ['price', 'Price'], ['rating', 'Rating'], ['distance', 'Distance']];

export default function AgencyList({ result, sort, onSort, loading, onBack, onSelect, selectedId }) {
  const agencies = result?.agencies || [];
  const ex = result?.excluded;
  const hidden = ex ? [
    ex.unverified && `${ex.unverified} not verified yet`,
    ex.notReady && `${ex.notReady} still setting up (no base area or driver)`,
    ex.noFreeVehicle && `${ex.noFreeVehicle} without a suitable free truck`,
    ex.outOfArea && `${ex.outOfArea} more than 25 km from your pickup`,
  ].filter(Boolean) : [];

  return (
    <section className="card estimate-card">
      <div className="card-head">
        <div>
          <h2>Recommended movers</h2>
          <p className="muted">Screen C6 · {result ? prettyDate(result.moveDate) : '…'} · verified agencies only</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onBack}>Back to estimate</button>
      </div>

      <div className="sort-chips" role="group" aria-label="Sort by">
        {SORTS.map(([id, label]) => (
          <button key={id} type="button" className={`chip${sort === id ? ' chip-on' : ''}`} aria-pressed={sort === id} onClick={() => onSort(id)}>
            {label}
          </button>
        ))}
      </div>

      {loading && <p className="muted">Loading movers…</p>}
      {!loading && agencies.length === 0 && (
        <div className="empty">
          <strong>No verified mover has a suitable truck free on this date.</strong>
          <p className="muted">Try another date.</p>
        </div>
      )}

      <div className="agency-list">
        {agencies.map((a) => (
          <article key={a.id} className={`agency${a.bestMatch ? ' best' : ''}${selectedId === a.id ? ' selected' : ''}`}>
            <div className="agency-main">
              <div className="agency-title">
                <h3>{a.name}</h3>
                {a.bestMatch && <span className="badge-best">BEST MATCH</span>}
              </div>
              <p className="muted">
                ★ {a.rating.toFixed(1)} ({a.ratingCount}) · Verified · arrives in ~{a.etaMin} min · {a.distanceKm} km away
              </p>
              <div className="score-bar" title={`Match score ${a.score}/100`}><i style={{ width: `${a.score}%` }} /></div>
            </div>
            <div className="agency-side">
              <strong>{taka(a.price)}</strong>
              <button type="button" className={`btn ${a.bestMatch ? 'btn-primary' : 'btn-secondary'}`} onClick={() => onSelect(a)}>
                Select
              </button>
            </div>
          </article>
        ))}
      </div>

      {hidden.length > 0 && <p className="muted small">Not shown: {hidden.join(', ')}.</p>}
      <p className="muted small">
        Ranking: rating 40% · distance to your pickup 35% · price 25%. The bar shows each mover’s match score.
      </p>
    </section>
  );
}
