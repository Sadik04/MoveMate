import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps } from './googleLoader.js';
import { decodePolyline } from './geo.js';

// Live map on Google Maps (C9 customer tracking, D3 driver route):
// truck marker that glides to each new GPS position and turns with the heading,
// GPS-accuracy circle, real road route (Routes API), live traffic layer, follow-the-truck mode.
const ANIMATE_MS = 1000;

function pinEl(kind, label) {
  const el = document.createElement('div');
  el.className = `gm-pin ${kind}`;
  el.innerHTML = `<span>${kind === 'pickup' ? 'P' : 'D'}</span>${label ? `<em>${label}</em>` : ''}`;
  return el;
}

function truckEl() {
  const el = document.createElement('div');
  el.className = 'gm-truck';
  el.innerHTML = '<div class="gm-arrow"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="#fff" d="M12 2 5 20l7-4 7 4z"/></svg></div><em></em>';
  return el;
}

export default function GoogleLiveMap({ config, pickup, dropoff, truck, routePolyline, target, follow, showTraffic, height = 420, onFail }) {
  const box = useRef(null);
  const g = useRef({}); // map objects
  const [ready, setReady] = useState(false);

  // 1. Create the map once.
  useEffect(() => {
    let cancelled = false;
    const failed = () => onFail?.('Google Maps refused the key (check the key restrictions and billing).');
    window.addEventListener('movemate-maps-auth-failed', failed);
    loadGoogleMaps(config.browserKey).then(async (maps) => {
      if (cancelled || !box.current) return;
      const { Map } = await maps.importLibrary('maps');
      const { AdvancedMarkerElement } = await maps.importLibrary('marker');
      const map = new Map(box.current, {
        center: pickup, zoom: 13, mapId: config.mapId || 'DEMO_MAP_ID',
        clickableIcons: false, streetViewControl: false, mapTypeControl: false, fullscreenControl: true,
        gestureHandling: 'cooperative',
      });
      const o = g.current;
      o.maps = maps;
      o.map = map;
      o.Marker = AdvancedMarkerElement;
      o.pickup = new AdvancedMarkerElement({ map, position: pickup, content: pinEl('pickup', pickup.areaName), title: 'Pickup' });
      o.dropoff = new AdvancedMarkerElement({ map, position: dropoff, content: pinEl('dropoff', dropoff.areaName), title: 'Drop-off' });
      o.route = new maps.Polyline({ map, strokeColor: '#2f6bff', strokeOpacity: 0.9, strokeWeight: 6, path: [] });
      o.straight = new maps.Polyline({
        map, path: [], strokeOpacity: 0,
        icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: '#f97316', scale: 3 }, offset: '0', repeat: '14px' }],
      });
      o.accuracy = new maps.Circle({ map, radius: 0, strokeOpacity: 0, fillColor: '#2f6bff', fillOpacity: 0.12, clickable: false });
      o.traffic = new maps.TrafficLayer();
      o.fitted = false;
      setReady(true);
    }).catch((err) => onFail?.(err.message));
    return () => {
      cancelled = true;
      window.removeEventListener('movemate-maps-auth-failed', failed);
      cancelAnimationFrame(g.current.anim);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.browserKey]);

  // 2. Live traffic layer on / off.
  useEffect(() => {
    if (ready) g.current.traffic.setMap(showTraffic ? g.current.map : null);
  }, [ready, showTraffic]);

  // 3. Move the truck smoothly to each new GPS position.
  useEffect(() => {
    const o = g.current;
    if (!ready || !truck) return;
    if (!o.truck) {
      o.truckEl = truckEl();
      o.truck = new o.Marker({ map: o.map, position: { lat: truck.lat, lng: truck.lng }, content: o.truckEl, title: truck.plateNo || 'Truck', zIndex: 10 });
      o.pos = { lat: truck.lat, lng: truck.lng };
    } else {
      const from = { ...o.pos };
      const to = { lat: truck.lat, lng: truck.lng };
      const start = performance.now();
      cancelAnimationFrame(o.anim);
      const step = (now) => {
        const t = Math.min(1, (now - start) / ANIMATE_MS);
        o.pos = { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t };
        o.truck.position = o.pos;
        if (t < 1) o.anim = requestAnimationFrame(step);
      };
      o.anim = requestAnimationFrame(step);
    }
    const arrow = o.truckEl.querySelector('.gm-arrow');
    arrow.style.transform = `rotate(${truck.heading ?? 0}deg)`;
    arrow.classList.toggle('no-heading', truck.heading === null || truck.heading === undefined);
    o.truckEl.querySelector('em').textContent = [truck.plateNo, truck.speedKmh !== null && truck.speedKmh !== undefined ? `${Math.round(truck.speedKmh)} km/h` : null].filter(Boolean).join(' · ');
    o.accuracy.setCenter({ lat: truck.lat, lng: truck.lng });
    o.accuracy.setRadius(truck.accuracyM && truck.accuracyM < 500 ? truck.accuracyM : 0);
    if (follow) o.map.panTo({ lat: truck.lat, lng: truck.lng });
  }, [ready, truck?.lat, truck?.lng, truck?.heading, truck?.speedKmh, truck?.accuracyM, follow]); // eslint-disable-line react-hooks/exhaustive-deps

  // 4. Road route (Google) or a dashed straight line to the next stop.
  useEffect(() => {
    const o = g.current;
    if (!ready) return;
    const path = routePolyline ? decodePolyline(routePolyline) : [];
    o.route.setPath(path);
    o.straight.setPath(!path.length && truck && target ? [{ lat: truck.lat, lng: truck.lng }, target] : []);
  }, [ready, routePolyline, truck?.lat, truck?.lng, target?.lat, target?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // 5. Fit everything on screen at the start and whenever the next stop changes.
  useEffect(() => {
    const o = g.current;
    if (!ready) return;
    const bounds = new o.maps.LatLngBounds();
    [pickup, dropoff, truck].filter(Boolean).forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }));
    if (!follow || !o.fitted) o.map.fitBounds(bounds, 60);
    o.fitted = true;
  }, [ready, target?.lat, follow]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="gmap" ref={box} style={{ height }} aria-label="Google map with the truck's live position" />;
}
