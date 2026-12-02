
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@ravero/design-tokens';
import type { MapRoute } from '../../src/api/types';
import {
  loadGoogleMaps,
  type GoogleMapsLibrary,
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
          resizeObserver = new ResizeObserver(fitRoute);
          resizeObserver.observe(container);
        }

        if (!cancelled) setMessage(null);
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
      polyline?.setMap(null);
      originMarker?.setMap(null);
      destinationMarker?.setMap(null);
    };
  }, [apiKey, origin, destination, originLabel, destinationLabel, path, retryCount]);

  return (
    <View style={styles.container}>
      <View
        nativeID={MAP_CONTAINER_ID}
        style={StyleSheet.absoluteFill}
      />

      {message ? (
        <View style={styles.message}>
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
    minHeight: 180,
    flex: 1,
    overflow: 'hidden',
    backgroundColor: colors.greyLight,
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
