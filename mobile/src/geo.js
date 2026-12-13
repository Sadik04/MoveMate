// Web-Mercator maths for OpenStreetMap tiles (no map package needed).
export const TILE = 256;

export function project(lat, lng, zoom) {
  const scale = TILE * 2 ** zoom;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale,
  };
}

/** Picks the closest zoom (max 16) that fits all points in the box, with padding. */
export function fitView(points, width, height, pad = 48) {
  const valid = points.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (valid.length === 0) return { zoom: 12, center: { lat: 23.78, lng: 90.4 } };
  let zoom = 16;
  for (; zoom > 3; zoom -= 1) {
    const xy = valid.map((p) => project(p.lat, p.lng, zoom));
    const w = Math.max(...xy.map((q) => q.x)) - Math.min(...xy.map((q) => q.x));
    const h = Math.max(...xy.map((q) => q.y)) - Math.min(...xy.map((q) => q.y));
    if (w <= width - pad * 2 && h <= height - pad * 2) break;
  }
  const lats = valid.map((p) => p.lat);
  const lngs = valid.map((p) => p.lng);
  return { zoom, center: { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 } };
}

/** Tiles needed to cover the box, and a function placing a lat/lng in box pixels. */
export function layout(center, zoom, width, height) {
  const c = project(center.lat, center.lng, zoom);
  const left = c.x - width / 2;
  const top = c.y - height / 2;
  const max = 2 ** zoom;
  const tiles = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx += 1) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + height) / TILE); ty += 1) {
      if (ty < 0 || ty >= max) continue;
      const wrapped = ((tx % max) + max) % max;
      tiles.push({ key: `${zoom}/${tx}/${ty}`, url: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${ty}.png`, x: tx * TILE - left, y: ty * TILE - top });
    }
  }
  const toPixel = (p) => {
    const q = project(p.lat, p.lng, zoom);
    return { x: q.x - left, y: q.y - top };
  };
  return { tiles, toPixel };
}

/** Decodes a Google encoded polyline into [{ lat, lng }]. */
export function decodePolyline(str) {
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (str && index < str.length) {
    for (const axis of [0, 1]) {
      let result = 0;
      let shift = 0;
      let b;
      do {
        b = str.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && index < str.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta; else lng += delta;
    }
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

/** Compass bearing in degrees from a to b (0 = north). */
export function bearing(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
  const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng));
  return Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
}
