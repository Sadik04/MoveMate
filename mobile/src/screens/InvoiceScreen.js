import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { getInvoice, getInvoiceLink, postReview } from '../api';
import { API_URL } from '../config';
import { BackHeader, Button, ErrorBox } from '../components/ui';
import { taka } from '../flow';
import { colors } from '../theme';

const METHOD = { bkash: 'bKash', nagad: 'Nagad', card: 'Card', cash_on_delivery: 'Cash on delivery' };
const NAMES = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

// Screen C10 - Invoice & rating (PB-13, PB-14): itemised invoice, PDF download, 1–5 stars + comment.
export default function InvoiceScreen({ session, bookingId, onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [thanks, setThanks] = useState(null);

  useEffect(() => {
    getInvoice(bookingId, session.token).then(setData).catch((err) => setError(err.message));
  }, [bookingId, session.token]);

  // The phone's browser cannot send the login header, so the server gives a 5-minute link.
  const openPdf = async () => {
    try {
      const { url } = await getInvoiceLink(bookingId, session.token);
      await Linking.openURL(`${API_URL}${url}`);
    } catch (err) {
      setError(err.message);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await postReview(bookingId, { rating: stars, comment }, session.token);
      setThanks(r.agency);
      setData((d) => ({ ...d, review: r.review, canReview: false }));
    } catch (err) {
      setError(err.fields?.rating || err.fields?.comment || err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return <View><BackHeader title="Invoice" onBack={onBack} /><ErrorBox message={error} />{!error && <ActivityIndicator color={colors.blue} />}</View>;
  }
  const inv = data.invoice;

  return (
    <View>
      <BackHeader title={`Invoice ${inv.invoiceNo}`} onBack={onBack} />
      <ErrorBox message={error} />
      <View style={styles.card}>
        <Text style={styles.muted}>{inv.bookingNo} · {inv.agency.name}</Text>
        <Text style={styles.muted}>{inv.pickup} → {inv.dropoff}</Text>
        <View style={styles.items}>
          {inv.lineItems.map((l) => (
            <View key={l.label} style={styles.row}>
              <Text style={styles.label}>{l.label}</Text>
              <Text style={styles.amount}>{l.amount < 0 ? `− ${taka(-l.amount)}` : taka(l.amount)}</Text>
            </View>
          ))}
        </View>
        <View style={styles.row}><Text style={styles.total}>Total</Text><Text style={styles.total}>{taka(inv.total)}</Text></View>
        <View style={styles.row}>
          <Text style={styles.paid}>Advance paid{inv.payment ? ` (${METHOD[inv.payment.method]})` : ''}</Text>
          <Text style={styles.paid}>− {taka(inv.advancePaid)}</Text>
        </View>
        <View style={[styles.row, styles.balance, inv.balanceDue > 0 && styles.balanceDue]}>
          <Text style={[styles.total, { color: inv.balanceDue > 0 ? '#C2410C' : '#166534' }]}>Balance due</Text>
          <Text style={[styles.total, { color: inv.balanceDue > 0 ? '#C2410C' : '#166534' }]}>{taka(inv.balanceDue)}</Text>
        </View>
      </View>
      <Button title="Download PDF" variant="outline" onPress={openPdf} />

      <Text style={styles.section}>Rate {inv.agency.name}</Text>
      {data.review ? (
        <View style={styles.card}>
          <Text style={styles.starsRead}>{'★'.repeat(data.review.rating)}<Text style={{ color: '#CBD5E1' }}>{'★'.repeat(5 - data.review.rating)}</Text></Text>
          {data.review.comment ? <Text style={styles.comment}>“{data.review.comment}”</Text> : null}
          <Text style={styles.ok}>{thanks ? `Thank you! Now ★ ${thanks.rating.toFixed(2)} from ${thanks.ratingCount} reviews.` : 'You reviewed this move.'}</Text>
        </View>
      ) : data.canReview ? (
        <View style={styles.card}>
          <View style={styles.starsRow} accessibilityRole="radiogroup">
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => setStars(n)} accessibilityRole="radio" accessibilityState={{ checked: stars === n }}
                accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`} hitSlop={6}>
                <Text style={[styles.star, n <= stars && styles.starOn]}>★</Text>
              </Pressable>
            ))}
            {stars > 0 && <Text style={styles.muted}>  {NAMES[stars - 1]}</Text>}
          </View>
          <TextInput value={comment} onChangeText={setComment} placeholder="Comment (optional)" multiline maxLength={500}
            style={styles.input} placeholderTextColor="#9AA3B8" />
          <Button title="Submit review" onPress={submit} disabled={!stars} loading={busy} />
        </View>
      ) : (
        <Text style={styles.muted}>Only the customer can rate the mover.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, padding: 14, marginBottom: 12 },
  muted: { color: colors.muted, fontSize: 13 },
  items: { marginVertical: 10, borderTopWidth: 1, borderTopColor: colors.light },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  label: { color: colors.ink, fontSize: 13.5, flex: 1, paddingRight: 8 },
  amount: { color: colors.ink, fontSize: 13.5, fontWeight: '600' },
  total: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  paid: { color: '#166534', fontSize: 14, fontWeight: '600' },
  balance: { backgroundColor: '#ECFDF3', borderRadius: 10, paddingHorizontal: 10, marginTop: 6 },
  balanceDue: { backgroundColor: '#FFF7ED' },
  section: { fontSize: 16, fontWeight: '800', color: colors.ink, marginTop: 18, marginBottom: 8 },
  starsRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  star: { fontSize: 36, color: '#CBD5E1', marginRight: 4 },
  starOn: { color: '#F59E0B' },
  starsRead: { fontSize: 26, color: '#F59E0B' },
  comment: { fontStyle: 'italic', color: colors.ink, marginTop: 6 },
  ok: { color: '#166534', fontWeight: '700', marginTop: 8 },
  input: { minHeight: 80, borderWidth: 1.5, borderColor: colors.line, borderRadius: 10, padding: 10, color: colors.ink, textAlignVertical: 'top', marginBottom: 10 },
});
