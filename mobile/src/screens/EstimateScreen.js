import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BackHeader, Button } from '../components/ui';
import { dhakaDate, prettyDate, taka } from '../flow';
import { colors } from '../theme';

// Screen C5 - Your estimate (PB-02 price + breakdown, PB-03 vehicle & crew + reason)
export default function EstimateScreen({ flow, setFlow, onBack, onFindMovers }) {
  const [showBreakdown, setShowBreakdown] = useState(false);
  const e = flow.estimate;
  const vehicle = `${e.vehicle.count > 1 ? `${e.vehicle.count} × ` : ''}${e.vehicle.label}`;
  const dates = Array.from({ length: 10 }, (_, i) => dhakaDate(i + 1));

  return (
    <View>
      <BackHeader title="Your estimate" onBack={onBack} />
      <Text style={styles.route}>{e.pickup.areaName} → {e.dropoff.areaName}</Text>

      <View style={styles.hero}>
        <Text style={styles.heroLabel}>Estimated price</Text>
        <Text style={styles.heroPrice}>{taka(e.price.min)} – {taka(e.price.max)}</Text>
        <Text style={styles.heroMeta}>
          {e.route.distanceKm} km · ~{e.route.durationMin} min · {e.homeType.label} · {e.loadM3} m³
        </Text>
        <Pressable onPress={() => setShowBreakdown((s) => !s)}>
          <Text style={styles.heroLink}>{showBreakdown ? 'Hide price breakdown' : 'View price breakdown ›'}</Text>
        </Pressable>
      </View>

      {showBreakdown && (
        <View style={styles.breakdown}>
          {e.breakdown.map((l) => (
            <View key={l.key} style={styles.line}>
              <Text style={styles.lineLabel}>{l.label}</Text>
              <Text style={styles.lineAmount}>{taka(l.amount)}</Text>
            </View>
          ))}
        </View>
      )}

      {[['Vehicle', vehicle], ['Crew', `${e.crew.size} packers`], ['Load', `${e.loadM3} m³`]].map(([k, v]) => (
        <View key={k} style={styles.row}>
          <Text style={styles.rowKey}>{k}</Text>
          <Text style={styles.rowValue}>{v}</Text>
        </View>
      ))}

      <View style={styles.why}>
        <Text style={styles.whyTitle}>Why this recommendation?</Text>
        {e.reason.map((r) => <Text key={r} style={styles.whyLine}>• {r}</Text>)}
      </View>

      <Text style={styles.section}>Move date</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dates}>
        {dates.map((iso) => {
          const on = flow.moveDate === iso;
          return (
            <Pressable key={iso} onPress={() => setFlow((f) => ({ ...f, moveDate: iso }))} style={[styles.date, on && styles.dateOn]}>
              <Text style={[styles.dateText, on && { color: '#fff' }]}>{prettyDate(iso)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Button title="Find movers" onPress={onFindMovers} />
      <Text style={styles.note}>Guest? You’ll be asked to log in only when you book.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  route: { fontSize: 14, color: colors.muted, marginBottom: 12 },
  hero: { backgroundColor: colors.navy, borderRadius: 16, padding: 18, marginBottom: 12 },
  heroLabel: { color: '#AFC0E4', fontSize: 13 },
  heroPrice: { color: '#fff', fontSize: 28, fontWeight: '800', marginTop: 4 },
  heroMeta: { color: '#AFC0E4', fontSize: 12.5, marginTop: 4 },
  heroLink: { color: '#FFD29A', fontWeight: '700', marginTop: 10, fontSize: 13.5 },
  breakdown: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, marginBottom: 12 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 6 },
  lineLabel: { flex: 1, color: colors.ink, fontSize: 13 },
  lineAmount: { fontWeight: '700', color: colors.ink, fontSize: 13 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.light },
  rowKey: { color: colors.muted, fontSize: 14 },
  rowValue: { color: colors.ink, fontWeight: '700', fontSize: 14, flexShrink: 1, textAlign: 'right' },
  why: { backgroundColor: '#FFF8EC', borderRadius: 12, padding: 12, marginTop: 12 },
  whyTitle: { fontWeight: '800', color: colors.ink, marginBottom: 4 },
  whyLine: { color: '#7A4B0C', fontSize: 13, lineHeight: 19 },
  section: { fontSize: 16, fontWeight: '800', color: colors.ink, marginTop: 16, marginBottom: 8 },
  dates: { gap: 8, paddingBottom: 4 },
  date: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  dateOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  dateText: { fontWeight: '700', color: colors.ink, fontSize: 13 },
  note: { textAlign: 'center', color: colors.muted, fontSize: 12.5, marginTop: 10 },
});
