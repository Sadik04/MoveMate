import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

export const STEPS = [
  ['dispatched', 'Dispatched'],
  ['arrived_at_pickup', 'Arrived'],
  ['in_transit', 'In transit'],
  ['completed', 'Completed'],
];

// 4-step status stepper (C9, D4)
export default function Stepper({ status }) {
  const current = STEPS.findIndex(([k]) => k === status);
  return (
    <View style={styles.row}>
      {STEPS.map(([key, label], i) => {
        const done = status === 'completed' || i < current;
        const now = i === current && status !== 'completed';
        return (
          <View key={key} style={styles.step}>
            <View style={[styles.dot, done && styles.done, now && styles.now]}>
              <Text style={[styles.dotText, (done || now) && { color: '#fff' }]}>{done ? '✓' : i + 1}</Text>
            </View>
            <Text style={[styles.label, now && { color: colors.blue, fontWeight: '800' }]}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 10 },
  step: { flex: 1, alignItems: 'center' },
  dot: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center' },
  done: { backgroundColor: colors.green },
  now: { backgroundColor: colors.blue },
  dotText: { fontWeight: '800', color: colors.muted, fontSize: 12 },
  label: { fontSize: 11, color: colors.muted, marginTop: 4, textAlign: 'center' },
});
