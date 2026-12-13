// Loads the Google Maps JavaScript API once (script tag, no npm package).
let loading = null;

export function loadGoogleMaps(key) {
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google.maps);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    window.__movemateMapsReady = () => resolve(window.google.maps);
    // Google calls this when the key is wrong, restricted or billing is off.
    window.gm_authFailure = () => window.dispatchEvent(new Event('movemate-maps-auth-failed'));
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=__movemateMapsReady`;
    script.async = true;
    script.onerror = () => { loading = null; reject(new Error('Could not load Google Maps (check the internet connection).')); };
    document.head.appendChild(script);
  });
  return loading;
}

let configPromise = null;
/** Map settings from the server, fetched once per page load. */
export function getMapConfig(token) {
  if (!configPromise) {
    configPromise = fetch('/api/maps/config', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : { provider: 'osm' }))
      .catch(() => ({ provider: 'osm' }));
  }
  return configPromise;
}
