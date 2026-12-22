import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

interface GoogleMapInstance {
  panTo: (position: { lat: number; lng: number }) => void;
  setCenter: (position: { lat: number; lng: number }) => void;
}

export function PilotHomeMap({ recenterSignal = 0 }: { recenterSignal?: number }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const markerRef = useRef<{ setMap: (map: GoogleMapInstance | null) => void } | null>(null);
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
    const scriptId = 'ravero-pilot-google-maps';
    const callbackName = '__raveroPilotMapsReady';

    const initialize = async () => {
      try {
        const googleWindow = window as typeof window & {
          google?: { maps?: { importLibrary?: (name: string) => Promise<unknown> } };
        };
        const maps = googleWindow.google?.maps;
        const importLibrary = maps?.importLibrary;
        if (!maps || !importLibrary) throw new Error('Google Maps JavaScript API is unavailable.');
        const mapsLibrary = await importLibrary.call(maps, 'maps') as {
          Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMapInstance;
        };
        const markerLibrary = await importLibrary.call(maps, 'marker') as {
          Marker: new (options: Record<string, unknown>) => { setMap: (map: GoogleMapInstance | null) => void };
        };
        if (!containerRef.current) throw new Error('Map container is unavailable.');
        const map = new mapsLibrary.Map(containerRef.current, {
          center: { lat: 17.385, lng: 78.4867 },
          zoom: 13,
          zoomControl: false,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        mapRef.current = map;

        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (!active) return;
            const center = { lat: position.coords.latitude, lng: position.coords.longitude };
            latestLocation.current = center;
            map.panTo(center);
            markerRef.current?.setMap(null);
            markerRef.current = new markerLibrary.Marker({
              map,
              position: center,
              title: 'Your location',
            });
            setLoading(false);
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
        navigator.geolocation.watchPosition(
          (position) => {
            if (!active) return;
            const center = { lat: position.coords.latitude, lng: position.coords.longitude };
            latestLocation.current = center;
            map.panTo(center);
            markerRef.current?.setMap(null);
            markerRef.current = new markerLibrary.Marker({
              map,
              position: center,
              title: 'Your location',
            });
          },
          () => undefined,
          { enableHighAccuracy: true, maximumAge: 1000 },
        );
        navigator.geolocation.watchPosition(
          (position) => {
            if (!active) return;
            const center = { lat: position.coords.latitude, lng: position.coords.longitude };
            map.panTo(center);
            markerRef.current?.setMap(null);
            markerRef.current = new markerLibrary.Marker({
              map,
              position: center,
              title: 'Your location',
            });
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

    const googleWindow = window as typeof window & {
      google?: { maps?: { importLibrary?: (name: string) => Promise<unknown> } };
      [key: string]: unknown;
    };
    if (googleWindow.google?.maps?.importLibrary) {
      void initialize();
    } else {
      (googleWindow as unknown as Record<string, unknown>)[callbackName] = () => void initialize();
      let script = document.getElementById(scriptId) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement('script');
        script.id = scriptId;
        script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&loading=async&callback=${callbackName}&v=weekly`;
        script.async = true;
        script.defer = true;
        script.onerror = () => {
          setLoading(false);
          setMessage('Google Maps JavaScript API failed to load.');
        };
        document.head.appendChild(script);
      }
    }

    return () => {
      active = false;
      markerRef.current?.setMap(null);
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
          <Pressable accessibilityRole="button" onPress={() => {
            setLoading(true);
            setMessage(null);
            setRetry((value) => value + 1);
          }}>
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
  overlayText: { color: '#10120E', fontSize: 13, textAlign: 'center' },
  retryText: { marginTop: 10, color: '#10120E', fontSize: 13, fontWeight: '800' },
});
