import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, getNotifications } from '../api';
import { API_URL } from '../config';
import { Button, ErrorBox } from '../components/ui';
import { colors } from '../theme';

// Each role gets its own home screen after login.
const ENDPOINT = {
  customer: '/api/customer/home',
  driver: '/api/driver/jobs',
};

export default function HomeScreen({ session, onLogout, onStartEstimate, onMyBookings }) {
  const { user, token } = session;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const [updates, setUpdates] = useState([]);

  // Refreshes every 5 seconds, so a driver sees a newly assigned job (Sprint 4) without reloading.
  useEffect(() => {
    const path = ENDPOINT[user.role];
    if (!path) return undefined;
    const load = () => {
      api(path, { token })
        .then(setData)
        .catch((err) => (err.status === 401 ? onLogout() : setError(err.message)));
      if (user.role === 'driver') getNotifications(token).then((n) => setUpdates(n.notifications.slice(0, 3))).catch(() => {});
    };
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [user.role, token, onLogout]);

  const firstName = user.fullName.split(' ')[0];

  return (
    <View>
      <View style={styles.top}>
        <View>
          <Text style={styles.h1}>Hi, {firstName}</Text>
          <Text style={styles.sub}>{user.email}</Text>
        </View>
        <View style={styles.rolePill}><Text style={styles.roleText}>{ROLE_LABEL[user.role]}</Text></View>
      </View>
      <ErrorBox message={error} />

      {user.role === 'customer' && <CustomerHome data={data} onStartEstimate={onStartEstimate} onMyBookings={onMyBookings} />}
      {user.role === 'driver' && <DriverHome data={data} updates={updates} />}
      {(user.role === 'agency_staff' || user.role === 'admin') && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Use the web dashboard</Text>
          <Text style={styles.cardText}>
            {ROLE_LABEL[user.role]} tools run on the web dashboard. Open {API_URL.replace(':5000', ':5173')} on your computer.
          </Text>
        </View>
      )}

      <Button title="Log out" variant="outline" onPress={onLogout} />
    </View>
  );
}

const ROLE_LABEL = { customer: 'Customer', driver: 'Driver', agency_staff: 'Agency Staff', admin: 'Super Admin' };

// Screen C3 - Customer home
function CustomerHome({ data, onStartEstimate, onMyBookings }) {
  return (
    <>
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
    </>
  );
}

// Screen D1 - Driver assigned jobs
function DriverHome({ data, updates }) {
  if (!data) return <ActivityIndicator color={colors.blue} style={{ marginVertical: 24 }} />;
  return (
    <>
      {updates.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Updates</Text>
          {updates.map((n) => (
            <View key={n.id} style={styles.job}>
              <Text style={[styles.jobRoute, !n.isRead && { color: colors.blue }]}>{n.title}</Text>
              <Text style={styles.cardText}>{n.message}</Text>
            </View>
          ))}
        </View>
      )}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>My jobs</Text>
        {data.jobs.length === 0 ? (
          <Text style={styles.cardText}>No jobs assigned yet. Your agency assigns jobs from its dashboard.</Text>
        ) : (
          data.jobs.map((j) => (
            <View key={j.id} style={styles.job}>
              <Text style={styles.jobRoute}>{j.bookingNo} · {j.moveDate} at {j.moveTime}</Text>
              <Text style={styles.cardText}>{j.pickup} → {j.dropoff}</Text>
              <Text style={styles.cardText}>Truck {j.vehiclePlate} · {j.crewSize} packers · Customer {j.customer.phone}</Text>
            </View>
          ))
        )}
      </View>
    </>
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
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 16, marginBottom: 6 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 6 },
  cardText: { fontSize: 13.5, color: colors.muted, lineHeight: 19 },
  job: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.light },
  jobRoute: { fontSize: 14, fontWeight: '700', color: colors.ink },
});
