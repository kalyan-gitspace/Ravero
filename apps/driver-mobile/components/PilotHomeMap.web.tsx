import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { loadDriverGoogleMaps } from '../src/maps/googleMapsLoader.web';

const GOOGLE_MAPS_WEB_MAP_ID =
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_MAP_ID?.trim() || 'DEMO_MAP_ID';

export function PilotHomeMap({ recenterSignal = 0 }: { recenterSignal?: number }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const watchIdRef = useRef<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const latestLocation = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY;
    if (!apiKey) {
      const timeout = setTimeout(() => {
        setLoading(false);
        setMessage('Google Maps web configuration is missing.');
      }, 0);
      return () => clearTimeout(timeout);
    }

    if (!navigator.geolocation) {
      const timeout = setTimeout(() => {
        setLoading(false);
        setMessage('Browser geolocation is not supported.');
      }, 0);
      return () => clearTimeout(timeout);
    }

    let active = true;
    const initialize = async () => {
      try {
        const library = await loadDriverGoogleMaps(apiKey);
        if (!active || !containerRef.current) return;
        const map = new library.Map(containerRef.current, {
          center: { lat: 17.385, lng: 78.4867 },
          zoom: 13,
          mapId: GOOGLE_MAPS_WEB_MAP_ID,
          cameraControl: false,
          panControl: false,
          zoomControl: false,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          rotateControl: false,
        });
        mapRef.current = map;
        const updateMarker = (position: { lat: number; lng: number }) => {
          if (markerRef.current?.setPosition) {
            markerRef.current.setPosition(position);
          } else if (markerRef.current?.setMap) {
            markerRef.current.setMap(null);
            markerRef.current = null;
          }
          if (!markerRef.current) {
            markerRef.current = new library.Marker({
              map,
              position,
              title: 'Your live location',
              icon: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(
                '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><circle cx="14" cy="14" r="14" fill="#4285F4" fill-opacity=".22"/><circle cx="14" cy="14" r="6" fill="#4285F4" stroke="#fff" stroke-width="2"/></svg>',
              ),
            });
          }
        };
        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (!active) return;
            const center = { lat: position.coords.latitude, lng: position.coords.longitude };
            latestLocation.current = center;
            map.panTo(center);
            updateMarker(center);
            setLoading(false);
            setMessage(null);
          },
          (error) => {
            if (!active) return;
            setLoading(false);
            setMessage(error.code === error.PERMISSION_DENIED
              ? 'Location permission was denied.'
              : 'Could not obtain your location.');
          },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
        );
        if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = navigator.geolocation.watchPosition(
          (position) => {
            if (!active) return;
            const center = { lat: position.coords.latitude, lng: position.coords.longitude };
            latestLocation.current = center;
            updateMarker(center);
          },
          () => undefined,
          { enableHighAccuracy: true, maximumAge: 1000 },
        );
      } catch (error) {
        if (!active) return;
        setLoading(false);
        setMessage(error instanceof Error ? error.message : 'Could not initialize Google Maps.');
      }
    };
    void initialize();
    return () => {
      active = false;
      if (markerRef.current?.setMap) markerRef.current.setMap(null);
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [retry]);

  useEffect(() => {
    if (recenterSignal > 0 && latestLocation.current) {
      mapRef.current?.panTo(latestLocation.current);
    }
  }, [recenterSignal]);

  return (
    <View style={styles.mapCard}>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      {loading ? (
        <View style={styles.overlay}>
          <ActivityIndicator />
          <Text style={styles.overlayText}>Finding your location…</Text>
        </View>
      ) : message ? (
        <View style={styles.overlay}>
          <Text style={styles.overlayText}>{message}</Text>
          <Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  mapCard: { width: '100%', height: '100%', overflow: 'hidden', backgroundColor: '#E5E7E2' },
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
