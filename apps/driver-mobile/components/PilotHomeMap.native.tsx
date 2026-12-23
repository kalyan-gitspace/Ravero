import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import MapView, { Marker, PROVIDER_GOOGLE, type Region } from 'react-native-maps';

const INITIAL_REGION: Region = {
  latitude: 17.385,
  longitude: 78.4867,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

export function PilotHomeMap({
  recenterSignal = 0,
}: {
  recenterSignal?: number;
}) {
  const mapRef = useRef<MapView>(null);
  const [region, setRegion] = useState<Region>(INITIAL_REGION);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [hasLocation, setHasLocation] = useState(false);
  const latestLocation = useRef<{ latitude: number; longitude: number } | null>(null);

  const locate = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setMessage(permission.canAskAgain
          ? 'Location permission was not granted.'
          : 'Location permission is denied. Enable it in device settings.');
        setLoading(false);
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const nextRegion: Region = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };
      setRegion(nextRegion);
      latestLocation.current = { latitude: nextRegion.latitude, longitude: nextRegion.longitude };
      setHasLocation(true);
      mapRef.current?.animateToRegion(nextRegion, 500);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not obtain your location.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeout = setTimeout(() => void locate(), 0);
    let subscription: Location.LocationSubscription | null = null;
    void Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, timeInterval: 5000, distanceInterval: 10 },
      (position) => {
        const nextRegion: Region = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        };
        setRegion(nextRegion);
        latestLocation.current = { latitude: nextRegion.latitude, longitude: nextRegion.longitude };
        setHasLocation(true);
      },
    ).then((nextSubscription) => {
      subscription = nextSubscription;
    }).catch(() => undefined);
    return () => {
      clearTimeout(timeout);
      subscription?.remove();
    };
  }, []);

  useEffect(() => {
    if (recenterSignal > 0 && latestLocation.current) {
      mapRef.current?.animateToRegion({
        latitude: latestLocation.current.latitude,
        longitude: latestLocation.current.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      }, 500);
    }
  }, [recenterSignal]);

  return (
    <View style={styles.mapCard}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        initialRegion={region}
        showsUserLocation={false}
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
        style={styles.map}
      >
        {hasLocation ? (
          <Marker
            coordinate={{ latitude: region.latitude, longitude: region.longitude }}
            title="Your live location"
            tracksViewChanges={false}
          >
            <View style={styles.liveLocationHalo}>
              <View style={styles.liveLocationDot} />
            </View>
          </Marker>
        ) : null}
      </MapView>
      {loading ? (
        <View style={styles.overlay}>
          <ActivityIndicator />
          <Text style={styles.overlayText}>Finding your location…</Text>
        </View>
      ) : message ? (
        <View style={styles.overlay}>
          <Text style={styles.overlayText}>{message}</Text>
          {message.includes('settings') ? (
            <Pressable accessibilityRole="button" onPress={() => void Location.requestForegroundPermissionsAsync()}>
              <Text style={styles.retryText}>Open settings</Text>
            </Pressable>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => void locate()}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  mapCard: { width: '100%', height: '100%', overflow: 'hidden', backgroundColor: '#E5E7E2' },
  map: { width: '100%', height: '100%' },
  liveLocationHalo: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(66,133,244,0.22)',
  },
  liveLocationDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#4285F4',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    backgroundColor: 'rgba(255,255,255,0.88)',
  },
  overlayText: { marginTop: 8, color: '#10120E', fontSize: 13, textAlign: 'center' },
  retryText: { marginTop: 10, color: '#10120E', fontSize: 13, fontWeight: '800' },
});
