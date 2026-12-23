import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

const GOOGLE_MAPS_WEB_MAP_ID =
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_MAP_ID?.trim() || 'DEMO_MAP_ID';

interface GoogleMapInstance {
  panTo: (position: { lat: number; lng: number }) => void;
  setCenter: (position: { lat: number; lng: number }) => void;
}

interface LiveLocationMarker {
  setMap?: (map: GoogleMapInstance | null) => void;
  setPosition?: (position: { lat: number; lng: number }) => void;
  position?: { lat: number; lng: number };
  map?: GoogleMapInstance | null;
}

export function PilotHomeMap({ recenterSignal = 0 }: { recenterSignal?: number }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const markerRef = useRef<LiveLocationMarker | null>(null);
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
    const scriptId = 'ravero-pilot-google-maps';
    const callbackName = '__raveroPilotMapsReady';

    const createLiveMarker = (
      markerLibrary: {
        AdvancedMarkerElement?: new (options: Record<string, unknown>) => LiveLocationMarker;
        Marker?: new (options: Record<string, unknown>) => LiveLocationMarker;
      },
      map: GoogleMapInstance,
      position: { lat: number; lng: number },
    ) => {
      if (markerRef.current) {
        if (markerRef.current.setPosition) {
          markerRef.current.setPosition(position);
          return;
        }
        if ('position' in markerRef.current && markerRef.current.map === map) {
          markerRef.current.position = position;
          return;
        }
        if (markerRef.current.setMap) {
          markerRef.current.setMap(null);
        } else {
          markerRef.current.map = null;
        }
      }
      if (markerLibrary.AdvancedMarkerElement) {
        const content = document.createElement('div');
        content.style.width = '28px';
        content.style.height = '28px';
        content.style.borderRadius = '50%';
        content.style.background = 'rgba(66,133,244,0.22)';
        content.style.display = 'flex';
        content.style.alignItems = 'center';
        content.style.justifyContent = 'center';
        content.innerHTML =
          '<div style="width:12px;height:12px;border-radius:50%;background:#4285F4;border:2px solid #fff"></div>';
        markerRef.current = new markerLibrary.AdvancedMarkerElement({
          map,
          position,
          title: 'Your live location',
          content,
        });
      } else if (markerLibrary.Marker) {
        const icon = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><circle cx="14" cy="14" r="14" fill="#4285F4" fill-opacity=".22"/><circle cx="14" cy="14" r="6" fill="#4285F4" stroke="#fff" stroke-width="2"/></svg>',
        );
        markerRef.current = new markerLibrary.Marker({
          map,
          position,
          title: 'Your live location',
          icon,
        });
      }
    };

    const initialize = async () => {
      try {
        const googleWindow = window as typeof window & {
          google?: {
            maps?: {
              importLibrary?: (name: string) => Promise<unknown>;
            };
          };
        };
        const maps = googleWindow.google?.maps;
        if (!maps?.importLibrary) throw new Error('Google Maps JavaScript API is unavailable.');

        const [mapsLibrary, markerLibrary] = await Promise.all([
          maps.importLibrary('maps') as Promise<{
            Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMapInstance;
          }>,
          maps.importLibrary('marker') as Promise<{
            AdvancedMarkerElement?: new (options: Record<string, unknown>) => LiveLocationMarker;
            Marker?: new (options: Record<string, unknown>) => LiveLocationMarker;
          }>,
        ]);
        if (!containerRef.current) throw new Error('Map container is unavailable.');

        const map = new mapsLibrary.Map(containerRef.current, {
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

        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (!active) return;
            const center = { lat: position.coords.latitude, lng: position.coords.longitude };
            latestLocation.current = center;
            map.panTo(center);
            createLiveMarker(markerLibrary, map, center);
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
            createLiveMarker(markerLibrary, map, center);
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
      if (markerRef.current?.setMap) {
        markerRef.current.setMap(null);
      } else if (markerRef.current) {
        markerRef.current.map = null;
      }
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
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setLoading(true);
              setMessage(null);
              setRetry((value) => value + 1);
            }}
          >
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
