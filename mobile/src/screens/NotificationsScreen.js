import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getNotifications, readAllNotifications, readNotification } from '../api';
import { BackHeader, ErrorBox } from '../components/ui';
import { useLiveRefresh } from '../live/LiveContext';
import { colors } from '../theme';

const ago = (iso) => {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

// Screen C11 - Notifications (PB-12): unread dots, tap to mark read, mark all read.
export default function NotificationsScreen({ session, onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setData(await getNotifications(session.token)); setError(''); } catch (err) { setError(err.message); }
  }, [session.token]);
  useLiveRefresh(load, { types: ['notification', 'read'] });

  const open = async (n) => {
    if (n.isRead) return;
    setData((d) => ({ unread: Math.max(0, d.unread - 1), notifications: d.notifications.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)) }));
    await readNotification(n.id, session.token).catch(load);
  };

  return (
    <View>
      <BackHeader title="Notifications" onBack={onBack} />
      <ErrorBox message={error} />
      {data?.unread > 0 && (
        <Pressable onPress={async () => { await readAllNotifications(session.token); load(); }} style={styles.markAll}>
          <Text style={styles.link}>Mark all as read ({data.unread})</Text>
        </Pressable>
      )}
      {data && data.notifications.length === 0 && <Text style={styles.empty}>No notifications yet.</Text>}
      {(data?.notifications || []).map((n) => (
        <Pressable key={n.id} onPress={() => open(n)} style={styles.row} accessibilityRole="button">
          <View style={[styles.dot, !n.isRead && styles.dotOn]} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, !n.isRead && { color: colors.blue }]}>{n.title}</Text>
            <Text style={styles.text}>{n.message}</Text>
          </View>
          <Text style={styles.time}>{ago(n.createdAt)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  markAll: { alignSelf: 'flex-end', marginBottom: 6 },
  link: { color: colors.blue, fontWeight: '700' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 30 },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.light },
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 5 },
  dotOn: { backgroundColor: colors.blue },
  title: { fontWeight: '800', color: colors.ink, fontSize: 14 },
  text: { color: colors.muted, fontSize: 13, marginTop: 2 },
  time: { color: '#94A3B8', fontSize: 11 },
});
