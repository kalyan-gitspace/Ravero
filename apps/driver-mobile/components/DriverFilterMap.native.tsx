import { useEffect, useRef, useState } from 'react';
import MapView, { Marker, Polygon, PROVIDER_GOOGLE, type LatLng, type Region } from 'react-native-maps';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { Navigation } from 'lucide-react-native';

export interface DriverFilterMapProps {
  coordinate: { latitude: number; longitude: number } | null;
  regions: { boundary: { type?: 'Polygon' | 'MultiPolygon'; coordinates: unknown } }[];
  onSelectCoordinate?: (coordinate: { latitude: number; longitude: number }) => void;
  onGpsError?: (message: string) => void;
  drawingMode?: boolean;
  drawingPoints?: { latitude: number; longitude: number }[];
  onDrawingPoint?: (coordinate: { latitude: number; longitude: number }) => void;
}

export function DriverFilterMap({ coordinate, regions, onSelectCoordinate, onGpsError, drawingMode = false, drawingPoints = [], onDrawingPoint }: DriverFilterMapProps) {
  const mapRef = useRef<MapView>(null);
  const [liveCoordinate, setLiveCoordinate] = useState<{ latitude: number; longitude: number } | null>(null);
  const [mapType, setMapType] = useState<'standard' | 'satellite'>('standard');
  const region: Region = coordinate
    ? { ...coordinate, latitudeDelta: 0.08, longitudeDelta: 0.08 }
    : { latitude: 17.385, longitude: 78.4867, latitudeDelta: 0.08, longitudeDelta: 0.08 };
  useEffect(() => {
    if (coordinate) {
      mapRef.current?.animateToRegion({ ...coordinate, latitudeDelta: 0.08, longitudeDelta: 0.08 });
    }
  }, [coordinate]);

  const centerOnGps = async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        onGpsError?.('Location permission was denied.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      if (!Number.isFinite(position.coords.latitude) || !Number.isFinite(position.coords.longitude)) {
        onGpsError?.('Device GPS did not return valid coordinates.');
        return;
      }
      const next = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      setLiveCoordinate(next);
      mapRef.current?.animateToRegion({ ...next, latitudeDelta: 0.01, longitudeDelta: 0.01 });
    } catch (gpsError) {
      onGpsError?.(gpsError instanceof Error ? gpsError.message : 'Device GPS is unavailable.');
    }
  };

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        initialRegion={region}
        onPress={(event) => {
          if (drawingMode) onDrawingPoint?.(event.nativeEvent.coordinate);
          else onSelectCoordinate?.(event.nativeEvent.coordinate);
        }}
        style={styles.map}
        toolbarEnabled={false}
        showsCompass={false}
        showsMyLocationButton={false}
        showsUserLocation={false}
        mapType={mapType}
      >
        {coordinate ? <Marker coordinate={coordinate} /> : null}
        {regions.map((regionBoundary, index) => {
          const raw = regionBoundary.boundary.coordinates as unknown;
          const points: number[][] =
            regionBoundary.boundary.type === 'MultiPolygon'
              ? (raw as number[][][][]).flatMap((polygon) => polygon.flatMap((ring) => ring))
              : (raw as number[][][]).flatMap((ring) => ring);
          const coordinates: LatLng[] = points
            .map(([longitude, latitude]) => ({
              latitude: Number(latitude),
              longitude: Number(longitude),
            }))
            .filter((point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude));
          return (
            <Polygon
              key={index}
              coordinates={coordinates}
              fillColor="rgba(22,163,74,0.12)"
              strokeColor="#16A34A"
              strokeWidth={3}
            />
          );
        })}
        {drawingPoints.map((point, index) => (
          <Marker key={index} coordinate={point} pinColor="#16A34A" />
        ))}
        {drawingPoints.length >= 3 ? (
          <Polygon
            coordinates={[...drawingPoints, drawingPoints[0]]}
            fillColor="rgba(22,163,74,0.12)"
            strokeColor="#16A34A"
            strokeWidth={3}
          />
        ) : null}
        {liveCoordinate ? (
          <Marker coordinate={liveCoordinate} tracksViewChanges={false}>
            <View style={styles.liveHalo}><View style={styles.liveDot} /></View>
          </Marker>
        ) : null}
      </MapView>
      <View style={styles.mapTypeControl}>
        <Pressable onPress={() => setMapType('standard')} style={[styles.mapTypeButton, mapType === 'standard' && styles.mapTypeButtonActive]}>
          <Text style={[styles.mapTypeText, mapType === 'standard' && styles.mapTypeTextActive]}>Map</Text>
        </Pressable>
        <Pressable onPress={() => setMapType('satellite')} style={[styles.mapTypeButton, mapType === 'satellite' && styles.mapTypeButtonActive]}>
          <Text style={[styles.mapTypeText, mapType === 'satellite' && styles.mapTypeTextActive]}>Satellite</Text>
        </Pressable>
      </View>
      <Pressable accessibilityLabel="Use current location" accessibilityRole="button" onPress={() => void centerOnGps()} style={styles.gpsButton}>
        <Navigation size={16} color="#4285F4" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { height: 220, overflow: 'hidden', borderRadius: 12, backgroundColor: '#E5E7E2' },
  map: { width: '100%', height: '100%' },
  gpsButton: { position: 'absolute', right: 10, bottom: 10, width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D7D7D7' },
  liveHalo: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(66,133,244,0.22)' },
  liveDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#4285F4', borderWidth: 2, borderColor: '#FFFFFF' },
  mapTypeControl: { position: 'absolute', top: 8, right: 8, flexDirection: 'row', overflow: 'hidden', borderRadius: 6, borderWidth: 1, borderColor: '#D7D7D7', backgroundColor: '#FFFFFF' },
  mapTypeButton: { height: 22, minWidth: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  mapTypeButtonActive: { backgroundColor: '#111111' },
  mapTypeText: { color: '#111111', fontSize: 9, fontWeight: '700' },
  mapTypeTextActive: { color: '#FFFFFF' },
});
