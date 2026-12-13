import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { getMyBookings, getNotifications, readAllNotifications } from '../api';
import { BackHeader, Button, ErrorBox } from '../components/ui';
import { PAYMENT_LABEL, STAGE, prettyDate, taka } from '../flow';
import { colors } from '../theme';
import Stepper from '../components/Stepper';
import { useLiveRefresh } from '../live/LiveContext';

// My Bookings + updates from the agency and driver, delivered live (Sprint 5).
export default function MyBookingsScreen({ session, banner, onBack, onPay, onNewEstimate, onTrack, onInvoice }) {
  const [bookings, setBookings] = useState(null);
  const [notes, setNotes] = useState({ unread: 0, notifications: [] });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [b, n] = await Promise.all([getMyBookings(session.token), getNotifications(session.token)]);
      setBookings(b.bookings);
      setNotes(n);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [session.token]);

  useLiveRefresh(load, { types: ['notification', 'booking', 'read'] });

  return (
    <View>
      <BackHeader title="My bookings" onBack={onBack} />
      {banner ? <View style={styles.banner}><Text style={styles.bannerText}>{banner}</Text></View> : null}
      <ErrorBox message={error} />

      {notes.notifications.length > 0 && (
        <View style={styles.updates}>
          <View style={styles.updatesHead}>
            <Text style={styles.updatesTitle}>Updates{notes.unread ? ` · ${notes.unread} new` : ''}</Text>
            {notes.unread > 0 && (
              <Pressable onPress={async () => { await readAllNotifications(session.token); load(); }}>
                <Text style={styles.link}>Mark read</Text>
              </Pressable>
            )}
          </View>
          {notes.notifications.slice(0, 4).map((n) => (
            <View key={n.id} style={[styles.update, !n.isRead && styles.unread]}>
              <Text style={styles.updateTitle}>{n.title}</Text>
              <Text style={styles.updateText}>{n.message}</Text>
            </View>
          ))}
        </View>
      )}

      {!bookings && !error && <ActivityIndicator color={colors.blue} style={{ marginTop: 30 }} />}
      {bookings && bookings.length === 0 && <Text style={styles.empty}>No bookings yet.</Text>}

      {(bookings || []).map((b) => {
        const [label, fg, bg] = STAGE[b.stage] || [b.stage, colors.ink, colors.light];
        return (
          <View key={b.id} style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardTitle}>{b.bookingNo} · {b.agency.name}</Text>
            </View>
            <Text style={[styles.badge, { color: fg, backgroundColor: bg }]}>{label}</Text>
            <Text style={styles.meta}>{prettyDate(b.moveDate)} at {b.moveTime} · {b.pickup.areaName} → {b.dropoff.areaName}</Text>
            <Text style={styles.meta}>
              {taka(b.totalPrice)} · {b.payment?.status === 'paid' ? `${taka(b.payment.amount)} paid (${PAYMENT_LABEL[b.payment.method]})`
                : b.payment?.status === 'refunded' ? 'Advance refunded'
                  : b.paymentOption === 'cash_on_delivery' ? 'Cash on delivery' : 'Not paid'}
            </Text>
            {b.stage === 'declined' && <Text style={styles.declined}>Declined: {b.rejectReason}</Text>}
            {b.assignment && (
              <View style={styles.assigned}>
                <Text style={styles.assignedText}>Truck {b.assignment.vehicle.plateNo} ({b.assignment.vehicle.label})</Text>
                {b.assignment.driver && <Text style={styles.assignedText}>Driver {b.assignment.driver.name} · {b.assignment.driver.phone}</Text>}
              </View>
            )}
            {b.transit && <Stepper status={b.status} />}
            {b.trackingActive && <Button title="Track live" onPress={() => onTrack(b)} />}
            {b.invoice && (
              <>
                <Text style={styles.invoice}>Invoice {b.invoice.invoiceNo}: total {taka(b.invoice.total)} · balance {taka(b.invoice.balanceDue)}{b.review ? ` · rated ★${b.review.rating}` : ''}</Text>
                <Button title={b.canReview ? 'Invoice & rate the mover' : 'View invoice'} variant={b.canReview ? 'primary' : 'outline'} onPress={() => onInvoice(b)} />
              </>
            )}
            {b.stage === 'awaiting_payment' && <Button title={`Pay ${taka(b.advanceAmount)} advance`} onPress={() => onPay(b)} />}
          </View>
        );
      })}

      <Button title="New estimate" variant="outline" onPress={onNewEstimate} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: '#DCFCE7', borderRadius: 12, padding: 12, marginBottom: 12 },
  bannerText: { color: '#166534', fontWeight: '700' },
  updates: { backgroundColor: colors.light, borderRadius: 14, padding: 12, marginBottom: 14 },
  updatesHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  updatesTitle: { fontWeight: '800', color: colors.ink },
  link: { color: colors.blue, fontWeight: '700' },
  update: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#E2E8F3' },
  unread: { borderLeftWidth: 3, borderLeftColor: colors.blue, paddingLeft: 8 },
  updateTitle: { fontWeight: '700', color: colors.ink, fontSize: 13.5 },
  updateText: { color: colors.muted, fontSize: 12.5, marginTop: 2 },
  empty: { color: colors.muted, textAlign: 'center', marginVertical: 20 },
  card: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, padding: 14, marginBottom: 10 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between' },
  cardTitle: { fontSize: 15, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  badge: { alignSelf: 'flex-start', fontSize: 11.5, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', marginTop: 6 },
  meta: { color: colors.muted, fontSize: 13, marginTop: 5 },
  declined: { color: colors.red, fontSize: 13, marginTop: 6, fontWeight: '600' },
  assigned: { backgroundColor: '#ECFDF3', borderRadius: 10, padding: 10, marginTop: 8 },
  assignedText: { color: '#166534', fontSize: 13, fontWeight: '600' },
  invoice: { color: '#166534', fontSize: 13, fontWeight: '700', marginTop: 8 },
});
