import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { colors } from '@ravero/design-tokens';
import type { MapRoute } from '../../src/api/types';

interface RouteMapProps {
  route: MapRoute;
  origin: { latitude: number; longitude: number };
  destination: { latitude: number; longitude: number };
  originLabel: string;
  destinationLabel: string;
  locationButtonBottomOffset?: number;
}

export function RouteMap({
  route,
  origin,
  destination,
  originLabel,
  destinationLabel,
}: RouteMapProps) {
  const mapRef = useRef<MapView>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  const coordinates = useMemo(
    () => route.geometry.coordinates.map(([longitude, latitude]) => ({ latitude, longitude })),
    [route.geometry.coordinates],
  );

  useEffect(() => {
    if (!mapReady || mapSize.width === 0 || mapSize.height === 0) return;
    mapRef.current?.fitToCoordinates([...coordinates, origin, destination], {
      edgePadding: { top: 120, right: 40, bottom: 28, left: 40 },
      animated: false,
    });
  }, [coordinates, destination, mapReady, mapSize, origin]);

  return (
    <View
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setMapSize((current) =>
          current.width === width && current.height === height ? current : { width, height },
        );
      }}
      style={styles.container}
    >
      <MapView
        ref={mapRef}
        onMapReady={() => setMapReady(true)}
        provider={PROVIDER_GOOGLE}
        showsUserLocation
        showsMyLocationButton={false}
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: { minHeight: 180, flex: 1, overflow: 'hidden', backgroundColor: colors.greyLight },
});
