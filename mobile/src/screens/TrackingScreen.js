import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import { getMyBookings, getTracking } from '../api';
import { BackHeader, Button, ErrorBox } from '../components/ui';
import LiveMap from '../components/LiveMap';
import Stepper from '../components/Stepper';
import { useLive } from '../live/LiveContext';
import { ETA_SOURCE } from '../flow';
import { colors } from '../theme';

// Screen C9 - Live tracking (PB-11). The truck moves on each live GPS event; also refreshes every 8 s.
export default function TrackingScreen({ session, bookingId: givenId, onBack }) {
  // Opened from "Track my move" without a booking: pick the move that is on the road now.
  const [bookingId, setBookingId] = useState(givenId || null);
  const [nothing, setNothing] = useState(null);
  useEffect(() => {
    if (givenId) return undefined;
    const find = () => getMyBookings(session.token).then(({ bookings }) => {
      const live = bookings.find((b) => b.trackingActive);
      if (live) { setBookingId(live.id); setNothing(null); return; }
      const next = bookings.find((b) => ['awaiting_payment', 'awaiting_agency', 'accepted'].includes(b.stage));
      setNothing({ next });
    }).catch(() => {});
    find();
    const t = setInterval(find, 8000); // starts tracking by itself when the driver accepts
    return () => clearInterval(t);
  }, [givenId, session.token]);

  const [t, setT] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const [error, setError] = useState('');
  const [, tick] = useState(0);

  const load = useCallback(async () => {
    if (!bookingId) return;
    try {
      const { tracking } = await getTracking(bookingId, session.token);
      setT(tracking);
      setBlocked(null);
      setError('');
    } catch (err) {
      if (err.status === 409) { setBlocked(err.body || { message: err.message }); setT(null); } else setError(err.message);
    }
  }, [bookingId, session.token]);

  useEffect(() => {
    load();
    const a = setInterval(load, 8000);
    const b = setInterval(() => tick((n) => n + 1), 1000);
    return () => { clearInterval(a); clearInterval(b); };
  }, [load]);

  const connected = useLive((type, d) => {
    if (d?.bookingId !== bookingId) return;
    if (type === 'tracking') {
      setT((cur) => (cur ? {
        ...cur, target: d.target,
        truck: { ...(cur.truck || {}), lat: d.lat, lng: d.lng, updatedAt: d.at, heading: d.heading, speedKmh: d.speedKmh, accuracyM: d.accuracyM, gpsSource: d.gpsSource },
        route: 'polyline' in d ? (d.polyline ? { polyline: d.polyline } : null) : cur.route,
        eta: { ...(cur.eta || {}), minutes: d.etaMin, distanceKm: d.distanceKm, source: d.source },
      } : cur));
    } else load();
  });

  const ago = t?.truck?.updatedAt ? Math.max(0, Math.round((Date.now() - new Date(t.truck.updatedAt).getTime()) / 1000)) : null;
  let headline = 'Waiting for GPS…';
  if (t?.status === 'arrived_at_pickup') headline = 'Truck is at the pickup · loading';
  else if (t?.eta?.minutes === 0) headline = 'Arriving now';
  else if (t?.eta?.minutes) headline = `${t.eta.minutes} min to ${t.target === 'dropoff' ? 'drop-off' : 'pickup'}`;
  const target = t && (t.target === 'dropoff' ? t.dropoff : t.pickup);

  return (
    <View>
      <BackHeader title={t ? `Track ${t.bookingNo}` : 'Live tracking'} onBack={onBack} />
      <Text style={styles.live}>{connected ? '● Live' : '○ Reconnecting…'}</Text>
      <ErrorBox message={error} />
      {!bookingId && nothing && (
        <View style={styles.card}>
          <Text style={styles.title}>No move on the road right now</Text>
          <Text style={styles.muted}>
            Live tracking starts when your driver accepts the job and sets off. This screen opens the map by itself then.
            {nothing.next ? ` Next move: ${nothing.next.bookingNo} on ${nothing.next.moveDate} at ${nothing.next.moveTime}.` : ' Book a move first.'}
          </Text>
        </View>
      )}
      {!t && !blocked && !error && (bookingId || !nothing) && <ActivityIndicator color={colors.blue} style={{ marginTop: 30 }} />}
      {blocked && (
        <View style={styles.card}>
          <Text style={styles.title}>{blocked.code === 'completed' ? 'Move completed' : 'Tracking has not started'}</Text>
          <Text style={styles.muted}>{blocked.message}</Text>
        </View>
      )}
      {t && (
        <>
          <LiveMap
            height={300}
            pickup={t.pickup}
            dropoff={t.dropoff}
            truck={t.truck}
            target={target}
            routePolyline={t.route?.polyline}
            showRouteToTarget={t.status !== 'arrived_at_pickup'}
          />
          <View style={styles.eta}>
            <Text style={styles.etaLabel}>ETA</Text>
            <Text style={styles.etaBig}>{headline}</Text>
            {t.eta?.distanceKm ? <Text style={styles.muted}>{t.eta.distanceKm} km away</Text> : null}
            <Text style={styles.small}>{ETA_SOURCE[t.eta?.source] || ''}{ago !== null ? ` · GPS ${ago < 5 ? 'just now' : `${ago} s ago`}` : ''}</Text>
            {t.truck && (
              <Text style={styles.small}>
                {[t.truck.speedKmh !== null && t.truck.speedKmh !== undefined ? `${Math.round(t.truck.speedKmh)} km/h` : null,
                  t.truck.accuracyM ? `GPS ±${t.truck.accuracyM} m` : null,
                  t.truck.gpsSource === 'demo' ? 'demo position' : t.truck.gpsSource === 'device' ? 'driver’s phone GPS' : null].filter(Boolean).join(' · ')}
              </Text>
            )}
            {ago !== null && ago > 30 && t.status !== 'arrived_at_pickup' && (
              <Text style={styles.stale}>No GPS from the driver for {ago < 120 ? `${ago} s` : `${Math.round(ago / 60)} min`}. Showing the last known position.</Text>
            )}
          </View>
          <Stepper status={t.status} />
          {t.driver && (
            <View style={styles.driver}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{t.driver.name}</Text>
                <Text style={styles.muted}>{t.truck?.plateNo || ''} · {t.agency.name}</Text>
              </View>
              <Button title="Call" onPress={() => Linking.openURL(`tel:${t.driver.phone}`)} />
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  live: { color: colors.green, fontWeight: '700', fontSize: 12, marginBottom: 4 },
  card: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, padding: 14, marginTop: 10 },
  title: { fontSize: 15, fontWeight: '800', color: colors.ink },
  muted: { color: colors.muted, fontSize: 13, marginTop: 3 },
  small: { color: colors.muted, fontSize: 11.5, marginTop: 4 },
  eta: { backgroundColor: colors.blueSoft, borderRadius: 14, padding: 14 },
  etaLabel: { fontSize: 11, fontWeight: '800', color: colors.muted, letterSpacing: 1 },
  etaBig: { fontSize: 22, fontWeight: '800', color: colors.blue, marginTop: 2 },
  stale: { color: '#92400E', backgroundColor: '#FEF3C7', borderRadius: 8, padding: 6, fontSize: 12, marginTop: 6 },
  driver: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, padding: 12, paddingTop: 2 },
});
