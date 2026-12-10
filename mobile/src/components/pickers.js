import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { colors } from '../theme';

/** Tap to open a full-screen list of areas. */
export function AreaPicker({ label, value, areas, onChange, error }) {
  const [open, setOpen] = useState(false);
  const selected = areas.find((a) => a.id === value);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable style={[styles.select, error && { borderColor: colors.red }]} onPress={() => setOpen(true)} accessibilityRole="button">
        <Text style={selected ? styles.value : styles.placeholder}>{selected ? selected.name : 'Choose an area…'}</Text>
        <Text style={styles.chev}>▾</Text>
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.modal}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>{label}</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10}><Text style={styles.close}>Close</Text></Pressable>
          </View>
          <FlatList
            data={areas}
            keyExtractor={(a) => a.id}
            renderItem={({ item }) => (
              <Pressable style={styles.row} onPress={() => { onChange(item.id); setOpen(false); }}>
                <Text style={[styles.rowText, item.id === value && { color: colors.blue, fontWeight: '800' }]}>{item.name}</Text>
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

/** − 0 + control */
export function Stepper({ value, onChange, min = 0, max = 30 }) {
  return (
    <View style={styles.stepper}>
      <Pressable style={[styles.stepBtn, value <= min && { opacity: 0.35 }]} disabled={value <= min} onPress={() => onChange(value - 1)} accessibilityLabel="Decrease">
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable style={[styles.stepBtn, styles.stepPlus, value >= max && { opacity: 0.35 }]} disabled={value >= max} onPress={() => onChange(value + 1)} accessibilityLabel="Increase">
        <Text style={[styles.stepText, { color: '#fff' }]}>+</Text>
      </Pressable>
    </View>
  );
}

export function LiftSwitch({ value, onChange }) {
  return (
    <View style={styles.lift}>
      <Text style={styles.liftText}>Lift</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.blue }} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: 12 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 6 },
  select: { height: 48, borderWidth: 1.5, borderColor: colors.line, borderRadius: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  value: { fontSize: 15, color: colors.ink },
  placeholder: { fontSize: 15, color: '#9AA3B8' },
  chev: { color: colors.muted, fontSize: 14 },
  error: { color: colors.red, fontSize: 12, marginTop: 5 },
  modal: { flex: 1, backgroundColor: '#fff', paddingTop: 50 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.light },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  close: { color: colors.blue, fontWeight: '700', fontSize: 15 },
  row: { paddingVertical: 15, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: colors.light },
  rowText: { fontSize: 16, color: colors.ink },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: { width: 32, height: 32, borderRadius: 8, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  stepPlus: { backgroundColor: colors.blue, borderColor: colors.blue },
  stepText: { fontSize: 18, fontWeight: '700', color: colors.ink, lineHeight: 20 },
  stepValue: { minWidth: 18, textAlign: 'center', fontWeight: '800', fontSize: 15, color: colors.ink },
  lift: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liftText: { fontSize: 13, fontWeight: '600', color: colors.muted },
});
