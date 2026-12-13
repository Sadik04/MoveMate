import { useEffect, useState } from 'react';
import { getMapConfig } from './googleLoader.js';
import GoogleLiveMap from './GoogleLiveMap.jsx';
import TileMap from './TileMap.jsx';
import { decodePolyline } from './geo.js';

/**
 * The live map used by tracking (C9) and the driver (D3).
 * Google Maps when GOOGLE_MAPS_BROWSER_KEY is set on the server, otherwise OpenStreetMap.
 */
export default function LiveMap({ token, pickup, dropoff, truck, routePolyline, target, height = 420, showRouteToTarget = true }) {
  const [config, setConfig] = useState(null);
  const [fallback, setFallback] = useState('');
  const [follow, setFollow] = useState(false);
  const [traffic, setTraffic] = useState(true);

  useEffect(() => { getMapConfig(token).then(setConfig); }, [token]);
  if (!config) return <div className="tilemap" style={{ height }} />;

  if (config.provider === 'google' && !fallback) {
    return (
      <div className="livemap">
        <GoogleLiveMap config={config} pickup={pickup} dropoff={dropoff} truck={truck} routePolyline={showRouteToTarget ? routePolyline : null}
          target={showRouteToTarget ? target : null} follow={follow} showTraffic={traffic} height={height} onFail={setFallback} />
        <div className="map-tools">
          <button type="button" className={`chip${follow ? ' chip-on' : ''}`} onClick={() => setFollow((f) => !f)} disabled={!truck}>Follow truck</button>
          <button type="button" className={`chip${traffic ? ' chip-on' : ''}`} onClick={() => setTraffic((t) => !t)}>Traffic</button>
        </div>
      </div>
    );
  }

  return (
    <>
      {fallback && <div className="alert small">Google Maps is not available ({fallback}) — showing OpenStreetMap.</div>}
      <TileMap
        height={height}
        markers={[
          { id: 'p', kind: 'pickup', lat: pickup.lat, lng: pickup.lng, label: pickup.areaName },
          { id: 'd', kind: 'dropoff', lat: dropoff.lat, lng: dropoff.lng, label: dropoff.areaName },
          ...(truck ? [{ id: 't', kind: 'truck', lat: truck.lat, lng: truck.lng, label: truck.plateNo }] : []),
        ]}
        lines={[
          { id: 'route', from: pickup, to: dropoff },
          ...(truck && target && showRouteToTarget && routePolyline ? [{ id: 'road', points: decodePolyline(routePolyline) }] : []),
          ...(truck && target && showRouteToTarget && !routePolyline ? [{ id: 'next', from: truck, to: target, dashed: true }] : []),
        ]}
      />
    </>
  );
}
