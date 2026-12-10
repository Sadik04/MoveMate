import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { createBooking, getTimeSlots } from '../api';
import { BackHeader, Button, ErrorBox, Field } from '../components/ui';
import { prettyDate, taka } from '../flow';
import { colors } from '../theme';

// Screen C7 - Booking details (PB-05)
export default function BookingScreen({ flow, setFlow, session, onBack, onBooked }) {
  const e = flow.estimate;
  const a = flow.selected;
  const [slots, setSlots] = useState([]);
  const [form, setForm] = useState({
    moveTime: '09:00',
    pickupAddress: e.pickup.address !== e.pickup.areaName ? `${e.pickup.address}, ${e.pickup.areaName}` : '',
    dropoffAddress: e.dropoff.address !== e.dropoff.areaName ? `${e.dropoff.address}, ${e.dropoff.areaName}` : '',
    contactPhone: session.user.phone ? session.user.phone.replace('+880', '0') : '',
    notes: '',
  });
  const [fields, setFields] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => { setForm((f) => ({ ...f, [k]: v })); setFields((f) => ({ ...f, [k]: undefined })); };
  const advance = Math.round((a.price * 0.2) / 10) * 10;

  useEffect(() => {
    getTimeSlots().then((r) => setSlots(r.timeSlots)).catch(() => setSlots(['09:00']));
  }, []);

  async function submit() {
    setBusy(true);
    setError('');
    setFields({});
    try {
      const { booking } = await createBooking({ ...form, estimateId: e.id, agencyId: a.id, moveDate: flow.moveDate }, session.token);
      setFlow((f) => ({ ...f, booking }));
      onBooked();
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
      setBusy(false);
    }
  }

  return (
    <View>
      <BackHeader title="Confirm booking" onBack={onBack} />
      <View style={styles.summary}>
        <Text style={styles.agency}>{a.name}</Text>
        <Text style={styles.meta}>★ {a.rating.toFixed(1)} · {e.vehicle.label} · {e.crew.size} packers</Text>
        <Text style={styles.meta}>{e.pickup.areaName} → {e.dropoff.areaName} · {prettyDate(flow.moveDate)}</Text>
      </View>
      <ErrorBox message={error} />

      <Text style={styles.label}>Start time</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.slots}>
        {slots.map((t) => {
          const on = form.moveTime === t;
          return (
            <Pressable key={t} onPress={() => set('moveTime')(t)} style={[styles.slot, on && styles.slotOn]}>
              <Text style={[styles.slotText, on && { color: '#fff' }]}>{t}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {fields.moveTime ? <Text style={styles.error}>{fields.moveTime}</Text> : null}

      <Field label={`Pickup address (${e.pickup.areaName})`} placeholder="House 12, Road 5" autoCapitalize="words"
        value={form.pickupAddress} onChangeText={set('pickupAddress')} error={fields.pickupAddress} />
      <Field label={`Drop-off address (${e.dropoff.areaName})`} placeholder="Block C, Road 4" autoCapitalize="words"
        value={form.dropoffAddress} onChangeText={set('dropoffAddress')} error={fields.dropoffAddress} />
      <Field label="Contact number" placeholder="017XXXXXXXX" keyboardType="phone-pad"
        value={form.contactPhone} onChangeText={set('contactPhone')} error={fields.contactPhone} />
      <Field label="Notes for the mover (optional)" placeholder="Narrow stairs, call on arrival…" autoCapitalize="sentences"
        value={form.notes} onChangeText={set('notes')} />

      <View style={styles.totals}>
        <Row label="Moving fare" value={taka(a.price)} />
        <Row label="Advance now (20%)" value={taka(advance)} />
        <Row label="Pay on moving day" value={taka(a.price - advance)} bold />
      </View>
      <Button title="Confirm & continue to payment" onPress={submit} loading={busy} />
    </View>
  );
}

function Row({ label, value, bold }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, bold && { fontWeight: '800' }]}>{label}</Text>
      <Text style={[styles.rowValue, bold && { fontWeight: '800' }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { backgroundColor: colors.light, borderRadius: 14, padding: 14, marginBottom: 14 },
  agency: { fontSize: 16, fontWeight: '800', color: colors.ink },
  meta: { fontSize: 13, color: colors.muted, marginTop: 3 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 6 },
  slots: { gap: 8, paddingBottom: 4, marginBottom: 12 },
  slot: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  slotOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  slotText: { fontWeight: '700', color: colors.ink, fontSize: 13 },
  error: { color: colors.red, fontSize: 12, marginBottom: 8 },
  totals: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  rowLabel: { color: colors.ink, fontSize: 14 },
  rowValue: { color: colors.ink, fontSize: 14, fontWeight: '600' },
});
