import { useEffect, useRef, useState } from 'react';
import { fitView, layout } from './geo.js';

/**
 * Integrated map (C9 / D3) drawn from OpenStreetMap tiles.
 * markers: [{ id, lat, lng, kind: 'pickup' | 'dropoff' | 'truck', label }]
 * lines:   [{ id, from, to, dashed }]
 */
export default function TileMap({ markers = [], lines = [], height = 340, fitTo }) {
  const box = useRef(null);
  const [width, setWidth] = useState(640);

  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const update = () => setWidth(el.clientWidth || 640);
    update();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { zoom, center } = fitView(fitTo || markers, width, height);
  const { tiles, toPixel } = layout(center, zoom, width, height);

  return (
    <div className="tilemap" ref={box} style={{ height }}>
      {tiles.map((t) => (
        <img key={t.key} className="tile" src={t.url} alt="" draggable="false" style={{ left: t.x, top: t.y }}
          onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
      ))}
      <svg className="map-lines" width={width} height={height}>
        {lines.filter((l) => l.points?.length > 1).map((l) => (
          <polyline key={l.id} className="route road" fill="none" points={l.points.map((pt) => { const q = toPixel(pt); return `${q.x},${q.y}`; }).join(' ')} />
        ))}
        {lines.filter((l) => l.from && l.to && Number.isFinite(l.from.lat) && Number.isFinite(l.to.lat)).map((l) => {
          const a = toPixel(l.from);
          const b = toPixel(l.to);
          return <line key={l.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={l.dashed ? 'route dashed' : 'route'} />;
        })}
      </svg>
      {markers.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng)).map((m) => {
        const p = toPixel(m);
        return (
          <div key={m.id} className={`map-marker ${m.kind}`} style={{ left: p.x, top: p.y }} title={m.label}>
            <span>{m.kind === 'truck' ? '🚚' : m.kind === 'pickup' ? 'P' : 'D'}</span>
            {m.label && <em>{m.label}</em>}
          </div>
        );
      })}
      <a className="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
    </div>
  );
}
