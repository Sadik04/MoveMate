import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { acceptJob, getCustomerHome, getDriverJobs, getNotifications, rejectJob } from '../api';
import { API_URL, APP_VERSION } from '../config';
import { Button, ErrorBox } from '../components/ui';
import Stepper from '../components/Stepper';
import { useLiveRefresh } from '../live/LiveContext';
import { STAGE, prettyDate } from '../flow';
import { colors } from '../theme';

// Each role gets its own home screen after login. Updates arrive live (Sprint 5).
export default function HomeScreen({ session, onLogout, onStartEstimate, onMyBookings, onNavigate }) {
  const { user, token } = session;
  const [data, setData] = useState(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const call = user.role === 'customer' ? getCustomerHome : user.role === 'driver' ? getDriverJobs : null;
    if (call) {
      call(token).then((d) => { setData(d); setError(''); })
        .catch((err) => (err.status === 401 ? onLogout() : setError(err.message)));
    }
    getNotifications(token).then((n) => setUnread(n.unread)).catch(() => {});
  }, [user.role, token, onLogout]);
  const connected = useLiveRefresh(load, { types: ['notification', 'booking', 'read'] });

  const firstName = user.fullName.split(' ')[0];

  return (
    <View>
      <View style={styles.top}>
        <View style={{ flex: 1 }}>
          <Text style={styles.h1}>Hi, {firstName}</Text>
          <Text style={styles.sub}>{connected ? '● Live · ' : ''}{ROLE_LABEL[user.role]}</Text>
        </View>
        <Pressable onPress={() => onNavigate('notifications')} style={styles.bell} accessibilityRole="button" accessibilityLabel={`Notifications, ${unread} unread`}>
          <Text style={styles.bellIcon}>🔔</Text>
          {unread > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text></View>}
        </Pressable>
      </View>
      <ErrorBox message={error} />

      {user.role === 'customer' && <CustomerHome data={data} onStartEstimate={onStartEstimate} onMyBookings={onMyBookings} onNavigate={onNavigate} />}
      {user.role === 'driver' && <DriverHome data={data} token={token} reload={load} onNavigate={onNavigate} setError={setError} />}
      {(user.role === 'agency_staff' || user.role === 'admin') && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Use the web dashboard</Text>
          <Text style={styles.cardText}>
            {ROLE_LABEL[user.role]} tools run on the web dashboard. Open {API_URL.replace(':5000', ':5173')} on your computer.
          </Text>
        </View>
      )}

      <Button title="My profile" variant="outline" onPress={() => onNavigate('profile')} />
      <Button title="Log out" variant="outline" onPress={onLogout} />
      <Text style={styles.version}>MoveMate {APP_VERSION}</Text>
    </View>
  );
}

const ROLE_LABEL = { customer: 'Customer', driver: 'Driver', agency_staff: 'Agency Staff', admin: 'Super Admin' };

// Screen C3 - Customer home with the active booking card (live status)
function CustomerHome({ data, onStartEstimate, onMyBookings, onNavigate }) {
  const b = data?.activeBooking;
  const [label, fg, bg] = b ? (STAGE[b.stage] || [b.stage, colors.ink, colors.light]) : [];
  return (
    <>
      {b && (
        <View style={[styles.card, b.trackingActive && styles.liveCard]}>
          <Text style={styles.eyebrow}>{b.trackingActive ? 'ON THE ROAD NOW' : 'YOUR NEXT MOVE'}</Text>
          <Text style={styles.cardTitle}>{b.bookingNo} · {b.agency.name}</Text>
          <Text style={[styles.pill, { color: fg, backgroundColor: bg }]}>{label}</Text>
          <Text style={styles.cardText}>{prettyDate(b.moveDate)} at {b.moveTime} · {b.pickup.areaName} → {b.dropoff.areaName}</Text>
          {b.transit && <Stepper status={b.status} />}
          {b.trackingActive && <Button title="Track live" onPress={() => onNavigate('track', { bookingId: b.id })} />}
        </View>
      )}
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>Plan a new move</Text>
        <Text style={styles.heroText}>Get a price in under 5 seconds.</Text>
        <Pressable onPress={onStartEstimate} style={styles.heroBtn} accessibilityRole="button">
          <Text style={styles.heroBtnText}>Start estimate</Text>
        </Pressable>
      </View>
      <View style={styles.stats}>
        <Stat label="Active bookings" value={data ? data.activeBookings : null} />
        <Stat label="All bookings" value={data ? data.totalBookings : null} />
      </View>
      <Button title="My bookings" variant="outline" onPress={onMyBookings} />
      <Button title={b?.trackingActive ? 'Track my move (live now)' : 'Track my move'} variant={b?.trackingActive ? 'primary' : 'outline'}
        onPress={() => onNavigate('track', b?.trackingActive ? { bookingId: b.id } : {})} />
    </>
  );
}

// Screen D1 - Driver assigned jobs: Accept / Reject new dispatches, open the others
function DriverHome({ data, token, reload, onNavigate, setError }) {
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  if (!data) return <ActivityIndicator color={colors.blue} style={{ marginVertical: 24 }} />;

  const accept = async (j) => {
    setBusy(true);
    try { await acceptJob(j.id, token); onNavigate('job', { jobId: j.id }); } catch (err) { setError(err.message); reload(); } finally { setBusy(false); }
  };
  const reject = async (j) => {
    setBusy(true);
    try { await rejectJob(j.id, reason, token); setRejecting(null); setReason(''); reload(); } catch (err) { setError(err.fields?.reason || err.message); } finally { setBusy(false); }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>My jobs</Text>
      {data.jobs.length === 0 && <Text style={styles.cardText}>No jobs assigned yet. New jobs appear here straight away.</Text>}
      {data.jobs.map((j) => (
        <View key={j.id} style={[styles.job, j.needsResponse && styles.newJob]}>
          <Text style={styles.jobRoute}>{j.bookingNo} · {j.moveDate} at {j.moveTime}</Text>
          <Text style={styles.cardText}>{j.pickup.address} → {j.dropoff.address}</Text>
          <Text style={styles.cardText}>{j.homeType} · {j.loadM3} m³ · {j.crewSize} packers · Truck {j.vehiclePlate}</Text>
          {j.needsResponse && rejecting !== j.id && (
            <View style={styles.row}>
              <View style={{ flex: 1 }}><Button title="Accept" onPress={() => accept(j)} loading={busy} /></View>
              <View style={{ flex: 1 }}><Button title="Reject" variant="outline" onPress={() => setRejecting(j.id)} disabled={busy} /></View>
            </View>
          )}
          {rejecting === j.id && (
            <View>
              <TextInput value={reason} onChangeText={setReason} placeholder="Reason, e.g. truck needs repair" style={styles.input} placeholderTextColor="#9AA3B8" />
              <View style={styles.row}>
                <View style={{ flex: 1 }}><Button title="Send" onPress={() => reject(j)} disabled={reason.trim().length < 5} loading={busy} /></View>
                <View style={{ flex: 1 }}><Button title="Cancel" variant="outline" onPress={() => setRejecting(null)} /></View>
              </View>
            </View>
          )}
          {!j.needsResponse && <Button title={j.trackingActive ? `Open job · ${STAGE[j.status]?.[0] || j.status}` : 'Open job'} variant="outline" onPress={() => onNavigate('job', { jobId: j.id })} />}
        </View>
      ))}
    </View>
  );
}

function Stat({ label, value }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      {value === null ? <ActivityIndicator color={colors.blue} /> : <Text style={styles.statValue}>{value}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 12, marginBottom: 20 },
  h1: { fontSize: 24, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  rolePill: { backgroundColor: '#FFF4E6', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  roleText: { color: '#B45309', fontWeight: '700', fontSize: 12 },
  hero: { backgroundColor: colors.blue, borderRadius: 16, padding: 18, marginBottom: 16 },
  heroTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  heroText: { color: '#DCE6FF', fontSize: 13, marginTop: 4 },
  heroBtn: { backgroundColor: '#fff', borderRadius: 10, alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 9, marginTop: 12 },
  heroBtnText: { color: colors.blue, fontWeight: '800' },
  stats: { flexDirection: 'row', gap: 12, marginBottom: 6 },
  stat: { flex: 1, backgroundColor: colors.light, borderRadius: 14, padding: 14 },
  statLabel: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  statValue: { fontSize: 26, fontWeight: '800', color: colors.ink, marginTop: 4 },
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 16, marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 6 },
  cardText: { fontSize: 13.5, color: colors.muted, lineHeight: 19 },
  job: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.light },
  version: { textAlign: 'center', color: '#9AA3B8', fontSize: 12, marginTop: 10 },
  newJob: { backgroundColor: '#FFFBEB', borderRadius: 10, paddingHorizontal: 8 },
  row: { flexDirection: 'row', gap: 10 },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, marginTop: 8, color: colors.ink },
  liveCard: { borderColor: colors.blue, borderWidth: 2 },
  eyebrow: { fontSize: 11, fontWeight: '800', color: colors.muted, letterSpacing: 1, marginBottom: 4 },
  pill: { alignSelf: 'flex-start', fontSize: 11.5, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', marginVertical: 6 },
  bell: { padding: 8 },
  bellIcon: { fontSize: 22 },
  badge: { position: 'absolute', top: 2, right: 0, backgroundColor: colors.red, borderRadius: 9, minWidth: 18, paddingHorizontal: 4, alignItems: 'center' },
  badgeText: { color: '#fff', fontSize: 10.5, fontWeight: '800' },
  jobRoute: { fontSize: 14, fontWeight: '700', color: colors.ink },
});
