// Road distance and driving time between two points.
// With GOOGLE_MAPS_API_KEY set, uses the Google Routes API (live traffic).
// Without it (or if Google fails), estimates from the straight-line distance,
// so the app always works in class demos without an API key.

const ROAD_FACTOR = 1.35;   // Dhaka roads are ~35% longer than a straight line
const CITY_SPEED_KMH = 18;  // average truck speed in Dhaka traffic

function haversineKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function estimateRoad(from, to) {
  // At least 1.5 km: even a move inside the same area involves some driving.
  const km = Math.max(1.5, haversineKm(from, to) * ROAD_FACTOR);
  return {
    distanceKm: Math.round(km * 10) / 10,
    durationMin: Math.round((km / CITY_SPEED_KMH) * 60) + 5,
    source: 'estimated',
  };
}

async function googleRoute(from, to, apiKey, { polyline = false } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': `routes.distanceMeters,routes.duration${polyline ? ',routes.polyline.encodedPolyline' : ''}`,
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
        destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
      }),
    });
    if (!res.ok) throw new Error(`Google Routes API ${res.status}`);
    const route = (await res.json()).routes?.[0];
    if (!route) throw new Error('No route found');
    return {
      distanceKm: Math.round(route.distanceMeters / 100) / 10,
      durationMin: Math.round(Number.parseInt(route.duration, 10) / 60),
      source: 'google',
      polyline: route.polyline?.encodedPolyline || null, // the real road route, drawn on the map
    };
  } finally {
    clearTimeout(timer);
  }
}

async function getRoute(from, to, options = {}) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (apiKey) {
    try {
      return await googleRoute(from, to, apiKey, options);
    } catch (err) {
      console.warn(`Google Routes failed (${err.message}); using estimated distance.`);
    }
  }
  return estimateRoad(from, to);
}

module.exports = { getRoute, estimateRoad, haversineKm, CITY_SPEED_KMH, ROAD_FACTOR };
