import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { getDriverJob, sendLocation, setJobStatus } from '../api';
import { BackHeader, Button, ErrorBox } from '../components/ui';
import * as Location from 'expo-location';
import LiveMap from '../components/LiveMap';
import { bearing } from '../geo';
import { STEPS } from '../components/Stepper';
import { useLive } from '../live/LiveContext';
import { ETA_SOURCE } from '../flow';
import { colors } from '../theme';

// D2 job details, D3 route & live GPS sharing (every 5 s), D4 transit status buttons.
// Live GPS uses the phone's location (expo-location). "Demo drive" is for classroom demos.
const SEND_EVERY_MS = 5000;

function demoStep(from, to) {
  const dLat = to.lat - from.lat;
  const dLng = to.lng - from.lng;
  const dist = Math.hypot(dLat, dLng);
  if (dist < 0.0012) return { lat: to.lat, lng: to.lng };
  const step = Math.min(dist, Math.max(0.003, dist * 0.22));
  return { lat: +(from.lat + (dLat / dist) * step).toFixed(6), lng: +(from.lng + (dLng / dist) * step).toFixed(6) };
}

export default function DriverJobScreen({ session, jobId, onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState('off'); // off | gps | demo
  const [firstFix, setFirstFix] = useState(0);
  const gpsFix = useRef(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const position = useRef(null);

  const load = useCallback(async () => {
    try {
      const d = await getDriverJob(jobId, session.token);
      setData(d);
      if (!position.current && d.position) position.current = { lat: d.position.lat, lng: d.position.lng };
      setError('');
    } catch (err) { setError(err.message); }
  }, [jobId, session.token]);

  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  useLive((type, d) => { if (d?.bookingId === jobId && type !== 'tracking') load(); });

  const job = data?.job;
  const active = Boolean(job?.trackingActive);

  // Real phone GPS while "Live GPS" is on (the app must stay open: foreground only).
  useEffect(() => {
    if (sharing !== 'gps') return undefined;
    let sub = null;
    let cancelled = false;
    gpsFix.current = null;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('Location permission is off. Allow location for Expo Go in Settings, or use Demo drive.');
        setSharing('off');
        return;
      }
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 3000, distanceInterval: 5 },
        (loc) => {
          const c = loc.coords;
          const first = !gpsFix.current;
          gpsFix.current = {
            lat: +c.latitude.toFixed(6), lng: +c.longitude.toFixed(6),
            heading: c.heading !== null && c.heading >= 0 ? c.heading : null, // -1 = unknown on iPhone
            speed: c.speed !== null && c.speed >= 0 ? c.speed : null,         // m/s
            accuracy: c.accuracy, source: 'device',
          };
          if (first) setFirstFix(Date.now());
        },
      );
      if (cancelled) sub.remove();
    })().catch((err) => { setError(`GPS: ${err.message}`); setSharing('off'); });
    return () => { cancelled = true; sub?.remove(); };
  }, [sharing]);

  // Send the position every 5 s (requirement: refresh every 5–10 s).
  useEffect(() => {
    if (sharing === 'off' || !active || !job) return undefined;
    const send = async () => {
      if (sharing === 'gps') {
        if (!gpsFix.current) return; // wait for the first real fix
        position.current = gpsFix.current;
      } else if (position.current && job.status !== 'arrived_at_pickup') {
        const from = position.current;
        const target = job.status === 'in_transit' ? job.dropoff : job.pickup;
        const next = demoStep(from, target);
        const moved = next.lat !== from.lat || next.lng !== from.lng;
        position.current = { ...next, heading: moved ? bearing(from, next) : from.heading ?? null, speed: moved ? 8.3 : 0, accuracy: 5, source: 'demo' };
      }
      if (!position.current) return;
      try {
        const r = await sendLocation(jobId, position.current, session.token);
        setSent((prev) => ({ at: Date.now(), eta: r.eta, pos: { ...position.current, ...r.gps }, route: r.eta.polyline ?? prev?.route ?? null }));
      } catch (err) {
        if (err.status === 409) setSharing('off');
        setError(err.message);
      }
    };
    send();
    const t = setInterval(send, SEND_EVERY_MS);
    return () => clearInterval(t);
  }, [sharing, active, job, jobId, session.token, firstFix]);

  const advance = async (status) => {
    setBusy(true);
    setError('');
    try {
      const r = await setJobStatus(jobId, status, session.token);
      setData((d) => ({ ...d, job: r.job }));
      if (status === 'completed') setSharing('off');
    } catch (err) { setError(err.message); } finally { setBusy(false); load(); }
  };

  if (!job) return <View><BackHeader title="Job" onBack={onBack} /><ErrorBox message={error} />{!error && <ActivityIndicator color={colors.blue} />}</View>;

  const truck = sent?.pos || data.tracking?.truck || data.position;
  const target = job.status === 'in_transit' ? job.dropoff : job.pickup;
  const eta = sent?.eta || (data.tracking?.eta ? { etaMin: data.tracking.eta.minutes, distanceKm: data.tracking.eta.distanceKm, source: data.tracking.eta.source } : null);
  const currentIdx = STEPS.findIndex(([k]) => k === job.status);
  const labels = { dispatched: 'Dispatched', arrived_at_pickup: 'Arrived at pickup', in_transit: 'In transit', completed: 'Completed' };

  return (
    <View>
      <BackHeader title={job.bookingNo} onBack={onBack} />
      <ErrorBox message={error} />
      {active && job.status !== 'arrived_at_pickup' && (
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>Head to the {job.status === 'in_transit' ? 'drop-off' : 'pickup'}</Text>
          <Text style={styles.bannerText}>{target.address}</Text>
          <Text style={styles.bannerText}>
            {eta?.etaMin > 0 ? `${eta.etaMin} min · ${eta.distanceKm} km · ${ETA_SOURCE[eta.source] || ''}` : eta?.etaMin === 0 ? `You are there — tap “${job.nextLabel}”` : 'Calculating…'}
          </Text>
          <Pressable style={styles.navBtn} onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${target.lat},${target.lng}&travelmode=driving`)}>
            <Text style={styles.navText}>Start navigation</Text>
          </Pressable>
        </View>
      )}
      <LiveMap
        height={260}
        pickup={job.pickup}
        dropoff={job.dropoff}
        truck={truck ? { ...truck, plateNo: 'You' } : null}
        target={target}
        routePolyline={sent?.route ?? data.tracking?.route?.polyline}
        showRouteToTarget={active && job.status !== 'arrived_at_pickup'}
      />
      {active && (
        <View style={styles.share}>
          <Text style={styles.shareTitle}>Share my location</Text>
          <Text style={styles.muted}>
            {sharing === 'off' && 'Off — the customer sees your last position. Keep MoveMate open while driving.'}
            {sharing === 'gps' && !gpsFix.current && 'Waiting for a GPS fix… (allow location access)'}
            {sharing !== 'off' && (sharing === 'demo' || gpsFix.current) && `Sending every 5 s${sent ? ` · last ${Math.round((Date.now() - sent.at) / 1000)} s ago` : ''}${sent?.pos?.accuracyM ? ` · ±${sent.pos.accuracyM} m` : ''}`}
          </Text>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Button title={sharing === 'gps' ? 'Stop GPS' : 'Live GPS'} variant={sharing === 'gps' ? 'outline' : 'primary'} onPress={() => setSharing((s) => (s === 'gps' ? 'off' : 'gps'))} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={sharing === 'demo' ? 'Stop demo' : 'Demo drive'} variant="outline" onPress={() => setSharing((s) => (s === 'demo' ? 'off' : 'demo'))} />
            </View>
          </View>
        </View>
      )}

      <Text style={styles.section}>Transit status</Text>
      {STEPS.map(([key], i) => {
        const done = i <= currentIdx;
        const next = key === job.nextStatus;
        return (
          <Pressable key={key} disabled={!next || busy} onPress={() => advance(key)} accessibilityRole="button"
            style={[styles.statusBtn, done && styles.statusDone, next && styles.statusNext, next && busy && { opacity: 0.6 }]}>
            <Text style={[styles.statusText, done && { color: '#166534' }, next && { color: '#fff' }]}>{done ? '✓ ' : `${i + 1}  `}{labels[key]}</Text>
          </Pressable>
        );
      })}
      {job.invoice && <Text style={styles.ok}>Completed · invoice {job.invoice.invoiceNo}. Collect ৳{job.invoice.balanceDue.toLocaleString('en-US')} from the customer.</Text>}

      <Text style={styles.section}>Job details</Text>
      <View style={styles.details}>
        <Text style={styles.muted}>Pickup</Text><Text style={styles.value}>{job.pickup.address}</Text>
        <Text style={styles.muted}>Drop-off</Text><Text style={styles.value}>{job.dropoff.address}</Text>
        <Text style={styles.muted}>Load</Text><Text style={styles.value}>{job.homeType} · {job.loadM3} m³ · {job.crewSize} packers · {job.vehiclePlate}</Text>
        <Text style={styles.muted}>Customer</Text><Text style={styles.value}>{job.customer.name} · {job.customer.phone}</Text>
      </View>
      <Button title="Call customer" variant="outline" onPress={() => Linking.openURL(`tel:${job.customer.phone}`)} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: colors.blue, borderRadius: 14, padding: 14 },
  bannerTitle: { color: '#fff', fontWeight: '800', fontSize: 16 },
  bannerText: { color: '#DCE6FF', fontSize: 13, marginTop: 3 },
  navBtn: { backgroundColor: '#fff', borderRadius: 10, alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, marginTop: 10 },
  navText: { color: colors.blue, fontWeight: '800' },
  share: { backgroundColor: colors.light, borderRadius: 14, padding: 12 },
  shareTitle: { fontWeight: '800', color: colors.ink },
  row: { flexDirection: 'row', gap: 10 },
  muted: { color: colors.muted, fontSize: 12.5, marginTop: 3 },
  section: { fontSize: 16, fontWeight: '800', color: colors.ink, marginTop: 18, marginBottom: 6 },
  statusBtn: { borderWidth: 2, borderColor: colors.line, borderRadius: 14, padding: 16, marginBottom: 8 },
  statusDone: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
  statusNext: { backgroundColor: colors.blue, borderColor: colors.blue },
  statusText: { fontSize: 17, fontWeight: '800', color: '#94A3B8' },
  ok: { color: '#166534', fontWeight: '700', marginTop: 4 },
  details: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, padding: 12 },
  value: { color: colors.ink, fontWeight: '700', fontSize: 14 },
});
