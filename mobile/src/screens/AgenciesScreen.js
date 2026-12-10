import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { getAgencies } from '../api';
import { BackHeader, ErrorBox } from '../components/ui';
import { prettyDate, taka } from '../flow';
import { colors } from '../theme';

// Screen C6 - Recommended movers (PB-04)
const SORTS = [['best', 'Best match'], ['price', 'Price'], ['rating', 'Rating'], ['distance', 'Distance']];

export default function AgenciesScreen({ flow, setFlow, session, onBack, onSelect }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError('');
    getAgencies(flow.estimate.id, flow.moveDate, flow.sort)
      .then((r) => !cancelled && setResult(r))
      .catch((err) => !cancelled && setError(err.message));
    return () => { cancelled = true; };
  }, [flow.estimate.id, flow.moveDate, flow.sort]);

  const ex = result?.excluded;
  const hidden = ex ? [ex.unverified && `${ex.unverified} unverified`, ex.noFreeVehicle && `${ex.noFreeVehicle} without a free truck`].filter(Boolean) : [];

  return (
    <View>
      <BackHeader title="Recommended movers" onBack={onBack} />
      <Text style={styles.sub}>{prettyDate(flow.moveDate)} · verified agencies only</Text>

      {flow.selected && (
        <View style={styles.selected}>
          <Text style={styles.selectedTitle}>Selected: {flow.selected.name} · {taka(flow.selected.price)}</Text>
          <Text style={styles.selectedText}>
            {session?.user.role === 'customer'
              ? `Logged in as ${session.user.fullName}. Booking confirmation and payment arrive in Sprint 3.`
              : 'Only customer accounts can book a move.'}
          </Text>
        </View>
      )}

      <View style={styles.sorts}>
        {SORTS.map(([id, label]) => {
          const on = flow.sort === id;
          return (
            <Pressable key={id} onPress={() => setFlow((f) => ({ ...f, sort: id }))} style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && { color: '#fff' }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <ErrorBox message={error} />
      {!result && !error && <ActivityIndicator color={colors.blue} style={{ marginTop: 30 }} />}
      {result && result.agencies.length === 0 && (
        <Text style={styles.empty}>No verified mover has a suitable truck free on this date. Go back and pick another date.</Text>
      )}

      {result?.agencies.map((a) => (
        <View key={a.id} style={[styles.card, a.bestMatch && styles.cardBest, flow.selected?.id === a.id && styles.cardSelected]}>
          <View style={styles.cardTop}>
            <Text style={styles.name}>{a.name}</Text>
            {a.bestMatch && <Text style={styles.badge}>BEST MATCH</Text>}
          </View>
          <Text style={styles.meta}>★ {a.rating.toFixed(1)} ({a.ratingCount}) · Verified · arrives ~{a.etaMin} min</Text>
          <View style={styles.bar}><View style={[styles.barFill, { width: `${a.score}%` }]} /></View>
          <View style={styles.cardBottom}>
            <Text style={styles.price}>{taka(a.price)}</Text>
            <Pressable onPress={() => onSelect(a)} style={[styles.select, a.bestMatch && styles.selectPrimary]}>
              <Text style={[styles.selectText, a.bestMatch && { color: '#fff' }]}>Select</Text>
            </Pressable>
          </View>
        </View>
      ))}

      {hidden.length > 0 && <Text style={styles.foot}>Not shown: {hidden.join(', ')}.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  sub: { color: colors.muted, fontSize: 13.5, marginBottom: 12 },
  selected: { backgroundColor: '#ECFDF3', borderColor: '#BBF7D0', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 12 },
  selectedTitle: { fontWeight: '800', color: '#166534' },
  selectedText: { color: '#166534', fontSize: 13, marginTop: 4 },
  sorts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 20 },
  card: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, padding: 14, marginBottom: 10 },
  cardBest: { borderColor: colors.blue },
  cardSelected: { borderColor: colors.green, backgroundColor: '#F6FEF9' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { fontSize: 15.5, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  badge: { backgroundColor: colors.orange, color: '#fff', fontSize: 10, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  meta: { color: colors.muted, fontSize: 12.5, marginTop: 4 },
  bar: { height: 5, backgroundColor: colors.light, borderRadius: 999, marginTop: 10, overflow: 'hidden' },
  barFill: { height: 5, backgroundColor: colors.blue, borderRadius: 999 },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  price: { fontSize: 18, fontWeight: '800', color: colors.blue },
  select: { borderWidth: 1.5, borderColor: colors.blue, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 8 },
  selectPrimary: { backgroundColor: colors.blue },
  selectText: { color: colors.blue, fontWeight: '700' },
  foot: { color: colors.muted, fontSize: 12, marginTop: 6 },
});
