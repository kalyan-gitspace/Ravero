
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors } from '@ravero/design-tokens';
import { LiveLocationIcon } from '../location/LiveLocationIcon';
import { hasValidMapCoordinates } from '../../src/location/mapSelectionConfirmation';
import type { MapRoute } from '../../src/api/types';
import {
  loadGoogleMaps,
  type GoogleMapsLibrary,
  type GoogleMapInstance,
} from '../../src/maps/googleMapsLoader.web';

interface RouteMapProps {
  route: MapRoute;
  origin: { latitude: number; longitude: number };
  destination: { latitude: number; longitude: number };
  originLabel: string;
  destinationLabel: string;
}

const MAP_CONTAINER_ID = 'ravero-google-route-map';

export function RouteMap({
  route,
  origin,
  destination,
  originLabel,
  destinationLabel,
}: RouteMapProps) {
  const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY;

  const [message, setMessage] = useState<string | null>(() =>
    apiKey
      ? 'Loading Google Maps...'
      : 'Google Maps web configuration is missing.',
  );
  const [canRetry, setCanRetry] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [locating, setLocating] = useState(false);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const libraryRef = useRef<GoogleMapsLibrary | null>(null);
  const liveLocationMarkerRef =
    useRef<InstanceType<GoogleMapsLibrary['Marker']> | null>(null);

  const updateLiveLocationMarker = useCallback(
    (latitude: number, longitude: number) => {
      const map = mapRef.current;
      const library = libraryRef.current;
      const location = { latitude, longitude };
      if (!map || !library) return;
      if (!hasValidMapCoordinates(location)) {
        setMessage('The device returned invalid location coordinates.');
        return;
      }

      liveLocationMarkerRef.current?.setMap(null);
      liveLocationMarkerRef.current = new library.Marker({
        map,
        position: { lat: latitude, lng: longitude },
        title: 'Your location',
        icon: {
          path: 'M -8,0 A 8,8 0 1,1 8,0 A 8,8 0 1,1 -8,0',
          fillColor: '#4285F4',
          fillOpacity: 1,
          strokeColor: '#FFFFFF',
          strokeWeight: 3,
          scale: 1,
        },
      });
    },
    [],
  );

  const path = useMemo(
    () =>
      route.geometry.coordinates.map(([longitude, latitude]) => ({
        lat: latitude,
        lng: longitude,
      })),
    [route.geometry.coordinates],
  );

  useEffect(() => {
    if (!apiKey) return;

    let cancelled = false;
    let polyline: InstanceType<GoogleMapsLibrary['Polyline']> | null = null;
    let originMarker: InstanceType<GoogleMapsLibrary['Marker']> | null = null;
    let destinationMarker: InstanceType<GoogleMapsLibrary['Marker']> | null =
      null;
    let resizeObserver: ResizeObserver | null = null;
    let locationWatchId: number | null = null;

    const renderMap = async () => {
      try {
        const library = await loadGoogleMaps(apiKey);

        if (cancelled) return;

        const container = document.getElementById(MAP_CONTAINER_ID);

        if (!container) {
          throw new Error('Google Maps container was not found.');
        }

        const map = new library.Map(container, {
          center: {
            lat: origin.latitude,
            lng: origin.longitude,
          },
          zoom: 13,
          zoomControl: false,
          mapTypeControl: false,
          scaleControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          rotateControl: false,
          panControl: false,
          clickableIcons: false,
          keyboardShortcuts: false,
        });
        mapRef.current = map;
        libraryRef.current = library;

        polyline = new library.Polyline({
          map,
          path,
          strokeColor: '#000000',
          strokeOpacity: 0.85,
          strokeWeight: 5,
        });

        originMarker = new library.Marker({
          map,
          position: {
            lat: origin.latitude,
            lng: origin.longitude,
          },
          title: `Pickup · ${originLabel}`,
        });

        destinationMarker = new library.Marker({
          map,
          position: {
            lat: destination.latitude,
            lng: destination.longitude,
          },
          title: `Destination · ${destinationLabel}`,
        });

        const bounds = new library.LatLngBounds();

        bounds.extend({
          lat: origin.latitude,
          lng: origin.longitude,
        });

        bounds.extend({
          lat: destination.latitude,
          lng: destination.longitude,
        });

        path.forEach((point) => bounds.extend(point));

        const fitRoute = () => map.fitBounds(bounds, { top: 120, right: 40, bottom: 28, left: 40 });
        fitRoute();
        if (typeof ResizeObserver !== 'undefined') {
          let previousWidth = container.clientWidth;
          resizeObserver = new ResizeObserver(([entry]) => {
            const nextWidth = entry?.contentRect.width;
            if (nextWidth !== undefined && nextWidth !== previousWidth) {
              previousWidth = nextWidth;
              fitRoute();
            }
          });
          resizeObserver.observe(container);
        }

        if (!cancelled) {
          setMessage(null);
          if (navigator.geolocation) {
            locationWatchId = navigator.geolocation.watchPosition(
              (position) => {
                if (!cancelled) {
                  updateLiveLocationMarker(
                    position.coords.latitude,
                    position.coords.longitude,
                  );
                }
              },
              (error) => {
                if (!cancelled) {
                  setMessage(
                    error.code === error.PERMISSION_DENIED
                      ? 'Location access is unavailable. The map will continue without a live GPS marker.'
                      : 'Could not load your current location. The map will continue without a live GPS marker.',
                  );
                }
              },
              { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 },
            );
          } else {
            setMessage('Location access is not supported by this browser.');
          }
        }
      } catch (error) {
        console.error(
          '[RAVERO] Google route map initialization failed:',
          error,
        );

        if (!cancelled) {
          setMessage(
            error instanceof Error
              ? error.message
              : 'Google Maps could not initialize.',
          );
          setCanRetry(true);
        }
      }
    };

    void renderMap();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (locationWatchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(locationWatchId);
      }
      mapRef.current = null;
      libraryRef.current = null;
      liveLocationMarkerRef.current?.setMap(null);
      liveLocationMarkerRef.current = null;
      polyline?.setMap(null);
      originMarker?.setMap(null);
      destinationMarker?.setMap(null);
    };
  }, [
    apiKey,
    origin,
    destination,
    originLabel,
    destinationLabel,
    path,
    retryCount,
    updateLiveLocationMarker,
  ]);

  const moveToCurrentLocation = () => {
    if (!mapRef.current) {
      setMessage('Google Maps is still loading. Please try again.');
      return;
    }

    if (!navigator.geolocation) {
      setMessage('Location access is not supported by this browser.');
      return;
    }

    setLocating(true);
    setMessage(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const map = mapRef.current;
        if (map) {
          updateLiveLocationMarker(
            position.coords.latitude,
            position.coords.longitude,
          );
          map.panTo({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        } else {
          setMessage('Google Maps is not ready to recenter.');
        }
        setLocating(false);
      },
      () => {
        setMessage(
          'Location access is required to center the map on your position.',
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  };

  return (
    <View style={styles.container}>
      <View
        nativeID={MAP_CONTAINER_ID}
        style={StyleSheet.absoluteFill}
      />

      <Pressable
        accessibilityLabel="Use current location"
        accessibilityRole="button"
        disabled={locating}
        onPress={moveToCurrentLocation}
        style={styles.currentLocationButton}
      >
        {locating ? (
          <ActivityIndicator color={colors.black} size="small" />
        ) : (
          <LiveLocationIcon size={22} />
        )}
      </Pressable>

      {message ? (
        <View pointerEvents={canRetry ? 'auto' : 'none'} style={styles.message}>
          <Text style={styles.messageText}>{message}</Text>
          {canRetry ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setMessage('Loading Google Maps...');
                setCanRetry(false);
                setRetryCount((count) => count + 1);
              }}
              style={styles.retryButton}
            >
              <Text style={styles.retryButtonText}>Retry map</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: 0,
    flex: 1,
    overflow: 'hidden',
    backgroundColor: colors.greyLight,
  },
  currentLocationButton: {
    position: 'absolute',
    right: 16,
    bottom: 32,
    zIndex: 1,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  message: {
    position: 'absolute',
    inset: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  retryButton: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: colors.black,
  },
  retryButtonText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
});
