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
    // Google leaves a field out when it is 0 (e.g. pickup and drop-off in the same area),
    // so a missing value means 0, never NaN.
    const meters = Number(route.distanceMeters ?? 0);
    const seconds = Number.parseInt(route.duration ?? '0', 10);
    if (!Number.isFinite(meters) || !Number.isFinite(seconds)) throw new Error('Route without distance');
    return {
      distanceKm: Math.round(meters / 100) / 10,
      durationMin: Math.round(seconds / 60),
      source: 'google',
      polyline: route.polyline?.encodedPolyline || null, // the real road route, drawn on the map
    };
  } finally {
    clearTimeout(timer);
  }
}

// A move inside one area still drives a few km between the two addresses, so a trip is
// never priced below this distance (pickup and drop-off areas share one map point).
const MIN_TRIP_KM = 2;

function withMinimum(route) {
  if (route.distanceKm >= MIN_TRIP_KM) return route;
  return { ...route, distanceKm: MIN_TRIP_KM, durationMin: Math.max(route.durationMin || 0, 10) };
}

async function getRoute(from, to, options = {}) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (apiKey) {
    try {
      return withMinimum(await googleRoute(from, to, apiKey, options));
    } catch (err) {
      console.warn(`Google Routes failed (${err.message}); using estimated distance.`);
    }
  }
  return withMinimum(estimateRoad(from, to));
}

module.exports = { MIN_TRIP_KM, getRoute, estimateRoad, haversineKm, CITY_SPEED_KMH, ROAD_FACTOR };
