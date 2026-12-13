import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { decodePolyline } from '../geo';
import { colors } from '../theme';

// Native live map (C9 / D3): Google Maps on Android, Apple Maps on iPhone in Expo Go
// (Google Maps on iPhone needs a custom build). Shows the truck's live GPS position
// turning with its heading, the GPS accuracy circle, the road route and live traffic.
const ll = (p) => ({ latitude: p.lat, longitude: p.lng });

export default function LiveMap({ pickup, dropoff, truck, routePolyline, target, height = 300, showRouteToTarget = true }) {
  const map = useRef(null);
  const [ready, setReady] = useState(false);
  const [follow, setFollow] = useState(false);
  const [traffic, setTraffic] = useState(true);

  const fitAll = () => {
    const pts = [pickup, dropoff, truck].filter((p) => p && Number.isFinite(p.lat)).map(ll);
    map.current?.fitToCoordinates(pts, { edgePadding: { top: 60, right: 50, bottom: 50, left: 50 }, animated: true });
  };

  useEffect(() => { if (ready) fitAll(); }, [ready, target?.lat]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (ready && follow && truck) map.current?.animateCamera({ center: ll(truck) }, { duration: 800 });
  }, [ready, follow, truck?.lat, truck?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const road = showRouteToTarget && routePolyline ? decodePolyline(routePolyline).map(ll) : [];
  const hasHeading = truck && truck.heading !== null && truck.heading !== undefined;

  return (
    <View style={[styles.box, { height }]}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
        initialRegion={{ ...ll(pickup), latitudeDelta: 0.08, longitudeDelta: 0.08 }}
        onMapReady={() => setReady(true)}
        showsTraffic={traffic}
        toolbarEnabled={false}
      >
        <Marker coordinate={ll(pickup)} title="Pickup" description={pickup.address}>
          <View style={[styles.pin, { backgroundColor: colors.blue }]}><Text style={styles.pinText}>P</Text></View>
        </Marker>
        <Marker coordinate={ll(dropoff)} title="Drop-off" description={dropoff.address}>
          <View style={[styles.pin, { backgroundColor: colors.green }]}><Text style={styles.pinText}>D</Text></View>
        </Marker>
        {road.length > 1 && <Polyline coordinates={road} strokeColor={colors.blue} strokeWidth={5} />}
        {!road.length && showRouteToTarget && truck && target && (
          <Polyline coordinates={[ll(truck), ll(target)]} strokeColor={colors.orange} strokeWidth={3} lineDashPattern={[8, 8]} />
        )}
        {truck && truck.accuracyM > 0 && truck.accuracyM < 500 && (
          <Circle center={ll(truck)} radius={truck.accuracyM} strokeWidth={0} fillColor="rgba(47,107,255,0.15)" />
        )}
        {truck && (
          <Marker coordinate={ll(truck)} anchor={{ x: 0.5, y: 0.5 }} title={truck.plateNo || 'Truck'}
            description={truck.speedKmh !== null && truck.speedKmh !== undefined ? `${Math.round(truck.speedKmh)} km/h` : undefined} zIndex={10}>
            <View style={[styles.truck, hasHeading && { transform: [{ rotate: `${truck.heading}deg` }] }]}>
              <Text style={styles.truckText}>{hasHeading ? '▲' : '🚚'}</Text>
            </View>
          </Marker>
        )}
      </MapView>
      <View style={styles.tools}>
        <Pressable onPress={() => setFollow((f) => !f)} style={[styles.tool, follow && styles.toolOn]} disabled={!truck}>
          <Text style={[styles.toolText, follow && { color: '#fff' }]}>Follow truck</Text>
        </Pressable>
        <Pressable onPress={() => setTraffic((t) => !t)} style={[styles.tool, traffic && styles.toolOn]}>
          <Text style={[styles.toolText, traffic && { color: '#fff' }]}>Traffic</Text>
        </Pressable>
        <Pressable onPress={fitAll} style={styles.tool}><Text style={styles.toolText}>Show all</Text></Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 14, overflow: 'hidden', marginVertical: 10, backgroundColor: '#EEF2F7' },
  pin: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#fff' },
  pinText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  truck: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.orange, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  truckText: { color: '#fff', fontSize: 15, fontWeight: '900' },
  tools: { position: 'absolute', top: 8, left: 8, flexDirection: 'row', gap: 6 },
  tool: { backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: colors.line },
  toolOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  toolText: { fontSize: 11.5, fontWeight: '700', color: colors.ink },
});
