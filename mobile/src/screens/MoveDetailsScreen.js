import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { createEstimate, getCatalog } from '../api';
import { BackHeader, Button, ErrorBox, Field } from '../components/ui';
import { AreaPicker, LiftSwitch, Stepper } from '../components/pickers';
import { colors } from '../theme';

// Screen C4 - Move details (PB-02). Works without an account.
export default function MoveDetailsScreen({ flow, setFlow, session, onBack, onEstimated }) {
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const d = flow.details;
  const set = (key) => (value) => setFlow((f) => ({ ...f, details: { ...f.details, [key]: value } }));
  const setQty = (id, qty) => setFlow((f) => ({ ...f, details: { ...f.details, heavyItems: { ...f.details.heavyItems, [id]: qty } } }));

  useEffect(() => {
    getCatalog().then(setCatalog).catch((err) => setError(err.message));
  }, []);

  async function submit() {
    setBusy(true);
    setError('');
    setFields({});
    try {
      const { estimate } = await createEstimate(d, session?.token);
      setFlow((f) => ({ ...f, estimate, selected: null }));
      onEstimated();
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  if (!catalog) {
    return (
      <View>
        <BackHeader title="Move details" onBack={onBack} />
        {error ? <ErrorBox message={error} /> : <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />}
      </View>
    );
  }

  return (
    <View>
      <BackHeader title="Move details" onBack={onBack} />
      <Text style={styles.sub}>Takes under a minute. No account needed.</Text>
      <ErrorBox message={error} />

      <Text style={styles.section}>Pickup</Text>
      <AreaPicker label="Pickup area" value={d.pickupArea} areas={catalog.areas} onChange={set('pickupArea')} error={fields.pickupArea} />
      <Field label="House / road (optional)" placeholder="House 12, Road 5" autoCapitalize="words" value={d.pickupAddress} onChangeText={set('pickupAddress')} />
      <View style={styles.floorRow}>
        <Text style={styles.floorLabel}>Floor</Text>
        <Stepper value={d.pickupFloor} onChange={set('pickupFloor')} />
        <LiftSwitch value={d.pickupHasLift} onChange={set('pickupHasLift')} />
      </View>

      <Text style={styles.section}>Drop-off</Text>
      <AreaPicker label="Drop-off area" value={d.dropoffArea} areas={catalog.areas} onChange={set('dropoffArea')} error={fields.dropoffArea} />
      <Field label="House / road (optional)" placeholder="Block C, Road 4" autoCapitalize="words" value={d.dropoffAddress} onChangeText={set('dropoffAddress')} />
      <View style={styles.floorRow}>
        <Text style={styles.floorLabel}>Floor</Text>
        <Stepper value={d.dropoffFloor} onChange={set('dropoffFloor')} />
        <LiftSwitch value={d.dropoffHasLift} onChange={set('dropoffHasLift')} />
      </View>

      <Text style={styles.section}>Home size</Text>
      <View style={styles.homes}>
        {catalog.homeTypes.map((h) => {
          const on = d.homeType === h.id;
          return (
            <Pressable key={h.id} onPress={() => set('homeType')(h.id)} style={[styles.home, on && styles.homeOn]}
              accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <Text style={[styles.homeText, on && { color: '#fff' }]}>{h.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {fields.homeType ? <Text style={styles.error}>{fields.homeType}</Text> : null}

      <Text style={styles.section}>Heavy items</Text>
      {catalog.heavyItems.map((item) => {
        const qty = d.heavyItems[item.id] || 0;
        return (
          <View key={item.id} style={[styles.item, qty > 0 && styles.itemOn]}>
            <View>
              <Text style={styles.itemName}>{item.label}</Text>
              <Text style={styles.itemHint}>{item.volumeM3} m³ each</Text>
            </View>
            <Stepper value={qty} onChange={(q) => setQty(item.id, q)} max={10} />
          </View>
        );
      })}
      {fields.heavyItems ? <Text style={styles.error}>{fields.heavyItems}</Text> : null}

      <Button title="Calculate estimate" variant="orange" onPress={submit} loading={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  sub: { color: colors.muted, fontSize: 13.5, marginBottom: 10 },
  section: { fontSize: 16, fontWeight: '800', color: colors.ink, marginTop: 12, marginBottom: 10 },
  floorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  floorLabel: { fontSize: 13, fontWeight: '600', color: colors.muted },
  homes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  home: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 },
  homeOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  homeText: { fontWeight: '700', color: colors.ink, fontSize: 14 },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1.5, borderColor: colors.line, borderRadius: 12, padding: 12, marginBottom: 8 },
  itemOn: { borderColor: colors.blue, backgroundColor: '#F5F8FF' },
  itemName: { fontSize: 14.5, fontWeight: '700', color: colors.ink },
  itemHint: { fontSize: 12, color: colors.muted, marginTop: 2 },
  error: { color: colors.red, fontSize: 12, marginTop: 6 },
});
