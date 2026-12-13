import { useState } from 'react';

// Single-series bar chart (bookings per day) with a hover tooltip and a table view.
// One series = one colour, no legend; the title says what the bars are.
export default function BarChart({ data, valueKey = 'value', labelKey = 'label', height = 200, tooltip, ariaLabel }) {
  const [hover, setHover] = useState(null);
  const [table, setTable] = useState(false);
  const W = 640;
  const pad = { top: 12, right: 8, bottom: 26, left: 32 };
  const innerW = W - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(1, ...data.map((d) => d[valueKey]));
  const step = max <= 4 ? 1 : Math.ceil(max / 4);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const slot = innerW / data.length;
  const barW = Math.max(2, Math.min(36, slot - 2)); // 2px gap between bars
  const every = Math.ceil(data.length / 10);
  const y = (v) => pad.top + innerH - (v / top) * innerH;

  return (
    <div className="barchart">
      <button type="button" className="link-btn chart-toggle" onClick={() => setTable((t) => !t)}>{table ? 'Show chart' : 'Show table'}</button>
      {table ? (
        <table className="table compact">
          <thead><tr><th>Day</th><th className="num">Bookings</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d[labelKey]}><td>{d[labelKey]}</td><td className="num">{d[valueKey]}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="chart-wrap">
          <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} className="grid" />
                <text x={pad.left - 6} y={y(t) + 4} className="axis" textAnchor="end">{t}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = pad.left + i * slot + (slot - barW) / 2;
              const v = d[valueKey];
              const h = Math.max(0, y(0) - y(v));
              const r = Math.min(4, barW / 2, h);
              return (
                <g key={d[labelKey]} onMouseEnter={() => setHover(i)}>
                  {/* hit target is the whole column, bigger than the bar */}
                  <rect x={pad.left + i * slot} y={pad.top} width={slot} height={innerH} fill="transparent" />
                  {v > 0 && (
                    <path className={`bar${hover === i ? ' on' : ''}`}
                      d={`M${x},${y(0)} V${y(v) + r} Q${x},${y(v)} ${x + r},${y(v)} H${x + barW - r} Q${x + barW},${y(v)} ${x + barW},${y(v) + r} V${y(0)} Z`} />
                  )}
                  {(i % every === 0 || i === data.length - 1) && (
                    <text x={x + barW / 2} y={height - 8} className="axis" textAnchor="middle">{d.short || d[labelKey]}</text>
                  )}
                </g>
              );
            })}
            <line x1={pad.left} x2={W - pad.right} y1={y(0)} y2={y(0)} className="baseline" />
          </svg>
          {hover !== null && (
            <div className="chart-tip" style={{ left: `${((pad.left + (hover + 0.5) * slot) / W) * 100}%` }}>
              {tooltip ? tooltip(data[hover]) : <><strong>{data[hover][labelKey]}</strong><span>{data[hover][valueKey]}</span></>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Half-circle meter for one percentage (completion rate). */
export function Gauge({ value, label }) {
  const pct = value === null || value === undefined ? null : Math.max(0, Math.min(100, value));
  const a = Math.PI * (1 - (pct ?? 0) / 100);
  const x = 100 + 80 * Math.cos(a);
  const yy = 100 - 80 * Math.sin(a);
  return (
    <svg viewBox="0 0 200 120" className="gauge" role="img" aria-label={`${label}: ${pct === null ? 'no finished bookings yet' : `${pct}%`}`}>
      <path d="M20,100 A80,80 0 0 1 180,100" className="track" />
      {pct > 0 && <path d={`M20,100 A80,80 0 0 1 ${x.toFixed(2)},${yy.toFixed(2)}`} className="value" />}
      <text x="100" y="92" textAnchor="middle" className="gauge-num">{pct === null ? '—' : `${pct}%`}</text>
      <text x="100" y="112" textAnchor="middle" className="axis">{label}</text>
    </svg>
  );
}
