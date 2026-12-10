import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { payBooking } from '../api';
import { BackHeader, Button, ErrorBox, Field } from '../components/ui';
import { taka } from '../flow';
import { colors } from '../theme';

// Screen C8 - Payment (PB-06). Sandbox: no real money moves.
const METHODS = [
  ['bkash', 'bKash'],
  ['nagad', 'Nagad'],
  ['card', 'Debit / credit card'],
  ['cash_on_delivery', 'Cash on delivery'],
];

export default function PaymentScreen({ booking, session, onBack, onPaid }) {
  const [method, setMethod] = useState('bkash');
  const [form, setForm] = useState({ walletNumber: '', pin: '', cardNumber: '', expiry: '', cvc: '' });
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => { setForm((f) => ({ ...f, [k]: v })); setFields((f) => ({ ...f, [k]: undefined })); };
  const wallet = method === 'bkash' || method === 'nagad';
  const amount = method === 'cash_on_delivery' ? booking.totalPrice : booking.advanceAmount;

  async function pay() {
    setBusy(true);
    setError('');
    setFields({});
    const body = { method };
    if (wallet) Object.assign(body, { walletNumber: form.walletNumber, pin: form.pin });
    if (method === 'card') Object.assign(body, { cardNumber: form.cardNumber, expiry: form.expiry, cvc: form.cvc });
    try {
      const { booking: updated } = await payBooking(booking.id, body, session.token);
      onPaid(updated);
    } catch (err) {
      setFields(err.fields || {});
      setError(err.status === 402 ? `Payment failed: ${err.message} Your booking is saved; try again.` : err.message);
      setBusy(false);
    }
  }

  return (
    <View>
      <BackHeader title="Payment" onBack={onBack} />
      <View style={styles.hero}>
        <Text style={styles.heroLabel}>{method === 'cash_on_delivery' ? 'Pay on moving day' : 'Advance to pay now (20%)'}</Text>
        <Text style={styles.heroAmount}>{taka(amount)}</Text>
        <Text style={styles.heroLabel}>Booking {booking.bookingNo} · {booking.agency.name}</Text>
      </View>
      <ErrorBox message={error} />

      {METHODS.map(([id, label]) => {
        const on = method === id;
        return (
          <Pressable key={id} onPress={() => { setMethod(id); setFields({}); setError(''); }} style={[styles.method, on && styles.methodOn]}
            accessibilityRole="radio" accessibilityState={{ selected: on }}>
            <View style={[styles.dot, on && styles.dotOn]} />
            <Text style={styles.methodText}>{label}</Text>
          </Pressable>
        );
      })}

      {wallet && (
        <>
          <Field label={`${method === 'bkash' ? 'bKash' : 'Nagad'} number`} placeholder="017XXXXXXXX" keyboardType="phone-pad"
            value={form.walletNumber} onChangeText={set('walletNumber')} error={fields.walletNumber} />
          <Field label="PIN" placeholder="•••••" secure keyboardType="number-pad" maxLength={5}
            value={form.pin} onChangeText={set('pin')} error={fields.pin} />
        </>
      )}
      {method === 'card' && (
        <>
          <Field label="Card number" placeholder="4242 4242 4242 4242" keyboardType="number-pad"
            value={form.cardNumber} onChangeText={set('cardNumber')} error={fields.cardNumber} />
          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Field label="Expiry (MM/YY)" placeholder="12/30" value={form.expiry} onChangeText={set('expiry')} error={fields.expiry} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="CVC" placeholder="123" keyboardType="number-pad" maxLength={4} value={form.cvc} onChangeText={set('cvc')} error={fields.cvc} />
            </View>
          </View>
        </>
      )}
      {method !== 'cash_on_delivery' && (
        <Text style={styles.hint}>
          Sandbox mode, no real money is charged.{' '}
          {wallet ? 'Use PIN 12345 (00000 simulates low balance).' : 'Card 4242 4242 4242 4242 is approved; 4000 0000 0000 0002 is declined.'}
        </Text>
      )}

      <Button title={method === 'cash_on_delivery' ? 'Confirm with cash on delivery' : `Pay ${taka(amount)}`} onPress={pay} loading={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.navy, borderRadius: 16, padding: 18, marginBottom: 14 },
  heroLabel: { color: '#AFC0E4', fontSize: 13 },
  heroAmount: { color: '#fff', fontSize: 30, fontWeight: '800', marginVertical: 4 },
  method: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderColor: colors.line, borderRadius: 12, padding: 14, marginBottom: 8 },
  methodOn: { borderColor: colors.blue, backgroundColor: '#F5F8FF' },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.muted },
  dotOn: { borderColor: colors.blue, borderWidth: 6 },
  methodText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  twoCol: { flexDirection: 'row', gap: 10 },
  hint: { backgroundColor: '#FFFBEB', color: '#7A4B0C', borderRadius: 10, padding: 10, fontSize: 12.5, marginTop: 6, overflow: 'hidden' },
});
