import { useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { colors } from '@ravero/design-tokens';
import type { MapRoute } from '../../src/api/types';

interface RouteMapProps {
  route: MapRoute;
  origin: { latitude: number; longitude: number };
  destination: { latitude: number; longitude: number };
  originLabel: string;
  destinationLabel: string;
}

export function RouteMap({
  route,
  origin,
  destination,
  originLabel,
  destinationLabel,
}: RouteMapProps) {
  const mapRef = useRef<MapView>(null);
  const coordinates = useMemo(
    () => route.geometry.coordinates.map(([longitude, latitude]) => ({ latitude, longitude })),
    [route.geometry.coordinates],
  );

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        initialRegion={{
          latitude: (origin.latitude + destination.latitude) / 2,
          longitude: (origin.longitude + destination.longitude) / 2,
          latitudeDelta: Math.max(Math.abs(origin.latitude - destination.latitude) * 1.6, 0.02),
          longitudeDelta: Math.max(Math.abs(origin.longitude - destination.longitude) * 1.6, 0.02),
        }}
      >
        <Polyline coordinates={coordinates} strokeColor="#2563EB" strokeWidth={5} />
        <Marker coordinate={origin} title="Pickup" description={originLabel} pinColor="#16A34A" />
        <Marker coordinate={destination} title="Destination" description={destinationLabel} pinColor="#DC2626" />
      </MapView>
      <View pointerEvents="none" style={styles.locationLabels}>
        <Text numberOfLines={1} style={styles.locationLabel}>Pickup · {originLabel}</Text>
        <Text numberOfLines={1} style={styles.locationLabel}>Destination · {destinationLabel}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { minHeight: 180, flex: 1, overflow: 'hidden', backgroundColor: colors.greyLight },
  locationLabels: { position: 'absolute', top: 8, left: 8, right: 8, gap: 5 },
  locationLabel: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.94)',
    color: colors.black,
    fontSize: 11,
    fontWeight: '600',
  },
});
