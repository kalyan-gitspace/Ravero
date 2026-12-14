
import { ArrowLeft, MapPin } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { useLocationSelection } from '../components/location/LocationSelectionContext';
import { useBookingSelection } from '../components/booking/BookingSelectionContext';
import { customerApi } from '../src/api/client';
import type { LocationTarget } from '../src/location/types';
import { saveRecentLocation } from '../src/location/recentLocations';
import { hasValidMapCoordinates, resolveMapSelection } from '../src/location/mapSelectionConfirmation';
import { getInitialMapCoordinates } from '../src/location/mapCamera';
import { RIDE_CATEGORIES } from '../src/booking/rideSelection';
import {
  loadGoogleMaps,
  type GoogleMapsLibrary,
  type GoogleMapInstance,
} from '../src/maps/googleMapsLoader.web';
import { LiveLocationIcon } from '../components/location/LiveLocationIcon';

const INITIAL_CENTER = { lat: 17.385, lng: 78.4867 };
const MAP_CONTAINER_ID = 'ravero-google-location-map';

export default function LocationMapWebScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    target?: string;
    locationContext?: string;
    category?: string;
    returnTo?: string;
    stops?: string;
    scheduledAt?: string;
    rescheduleBookingId?: string;
    latitude?: string | string[];
    longitude?: string | string[];
  }>();

  const target: LocationTarget =
    params.target === 'drop' ? 'drop' : 'pickup';

  const { pickup, drop, selectLocation } = useLocationSelection();
  const { selectedCategory, selectedServiceTypeCode, selectCategory } =
    useBookingSelection();
  const initialCoordinates = getInitialMapCoordinates(
    target,
    pickup,
    drop,
    params.latitude,
    params.longitude,
  );
  const initialLatitude = initialCoordinates?.latitude ?? INITIAL_CENTER.lat;
  const initialLongitude = initialCoordinates?.longitude ?? INITIAL_CENTER.lng;
  const initialZoom = initialCoordinates ? 16 : 13;

  const [confirming, setConfirming] = useState(false);
  const [locating, setLocating] = useState(false);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const libraryRef = useRef<GoogleMapsLibrary | null>(null);
  const userMarkerRef = useRef<InstanceType<GoogleMapsLibrary['Marker']> | null>(null);
  const [message, setMessage] = useState<string | null>(() =>
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY
      ? 'Loading Google Maps...'
      : 'Google Maps web configuration is missing.',
  );

  useEffect(() => {
    const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY;

    if (!apiKey) return;

    let active = true;
    let map: GoogleMapInstance | null = null;

    const initializeMap = async () => {
      try {
        const library = await loadGoogleMaps(apiKey);

        if (!active) return;

        const container = document.getElementById(MAP_CONTAINER_ID);

        if (!container) {
          throw new Error('Google Maps container was not found.');
        }

        map = new library.Map(container, {
          center: { lat: initialLatitude, lng: initialLongitude },
          zoom: initialZoom,
          zoomControl: false,
          mapTypeControl: false,
          streetViewControl: false,
          panControl: false,
          fullscreenControl: false,
        });
        mapRef.current = map;
        libraryRef.current = library;

        if (active) {
          setMessage(null);
        }
      } catch (error) {
        console.error(
          '[RAVERO] Google location map initialization failed:',
          error,
        );

        if (active) {
          setMessage(
            error instanceof Error
              ? error.message
              : 'Google Maps could not initialize.',
          );
        }
      }
    };

    void initializeMap();

    return () => {
      active = false;
      mapRef.current = null;
      libraryRef.current = null;
      userMarkerRef.current?.setMap(null);
      userMarkerRef.current = null;
    };
  }, [initialLatitude, initialLongitude, initialZoom, target]);

  const moveToCurrentLocation = async () => {
    if (!navigator.geolocation) {
      setMessage('Location access is not supported by this browser.');
      return;
    }
    setLocating(true);
    setMessage(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextCenter = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        mapRef.current?.panTo(nextCenter);
        if (libraryRef.current) {
          userMarkerRef.current?.setMap(null);
          userMarkerRef.current = new libraryRef.current.Marker({
            map: mapRef.current,
            position: nextCenter,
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
        }
        setLocating(false);
      },
      () => {
        setMessage('Location access is required to center the map on your position.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  };

  const confirmLocation = async () => {
    setConfirming(true);
    setMessage(null);

    try {
      const mapCenter = mapRef.current?.getCenter();
      if (!mapCenter) {
        throw new Error('The selected map center is unavailable.');
      }
      const center = {
        latitude: mapCenter.lat(),
        longitude: mapCenter.lng(),
      };
      if (!hasValidMapCoordinates(center)) {
        throw new Error('The selected map center has invalid coordinates.');
      }

      const geocodedLocation = await customerApi.reverseGeocode(
        center.latitude,
        center.longitude,
      );
      const confirmation = resolveMapSelection(
        target,
        geocodedLocation,
        center,
        pickup,
        drop,
        params.returnTo,
      );

      try {
        await saveRecentLocation(confirmation.location, 'Map location');
      } catch (error) {
        console.error('Could not save the selected map location to recent places.', error);
      }

      selectLocation(target, confirmation.location);
      const selectedCategoryParam =
        typeof params.category === 'string'
          ? RIDE_CATEGORIES.find((category) => category === params.category)
          : undefined;
      if (
        selectedCategoryParam &&
        selectedCategoryParam !== selectedCategory
      ) {
        selectCategory(selectedCategoryParam);
      }

      if (confirmation.destination === 'open-route-preview') {
        router.dismissTo({
          pathname: '/route-preview',
          params: {
            category: selectedCategoryParam ??
              (typeof params.category === 'string' ? params.category : selectedCategory),
            serviceTypeCode: selectedServiceTypeCode,
            ...(typeof params.stops === 'string' ? { stops: params.stops } : {}),
            ...(typeof params.scheduledAt === 'string'
              ? { scheduledAt: params.scheduledAt }
              : {}),
            ...(typeof params.rescheduleBookingId === 'string'
              ? { rescheduleBookingId: params.rescheduleBookingId }
              : {}),
          },
        });
      } else if (params.returnTo === 'ride-selection') {
        router.dismissTo({ pathname: '/route-preview' });
      } else if (
        params.returnTo === 'category-location' &&
        !hasValidMapCoordinates(target === 'pickup' ? drop : pickup)
      ) {
        router.replace({
          pathname: '/location-search',
          params: {
            target: target === 'pickup' ? 'drop' : 'pickup',
            category: typeof params.category === 'string' ? params.category : selectedCategory,
            ...(typeof params.locationContext === 'string'
              ? { locationContext: params.locationContext }
              : {}),
            returnTo: 'category-location',
          },
        });
      } else {
        router.dismiss(2);
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not verify the selected map location.',
      );
    } finally {
      setConfirming(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Icon icon={ArrowLeft} size={22} />
        </Pressable>

        <Text style={styles.title}>Set location on map</Text>
      </View>

      <View style={styles.mapArea}>
        <View
          nativeID={MAP_CONTAINER_ID}
          style={StyleSheet.absoluteFill}
        />

        <View pointerEvents="none" style={styles.centerMarker}>
          <Icon color={colors.black} icon={MapPin} size={36} />
        </View>
        <Pressable
          accessibilityLabel="Use current location"
          accessibilityRole="button"
          disabled={locating}
          onPress={() => void moveToCurrentLocation()}
          style={styles.currentLocationButton}
        >
          {locating ? (
            <ActivityIndicator color={colors.black} size="small" />
          ) : (
            <LiveLocationIcon size={22} />
          )}
        </Pressable>

        {message ? (
          <View pointerEvents="none" style={styles.mapMessage}>
            <Text style={styles.error}>{message}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.bottomPanel}>
        <Text style={styles.helper}>
          Move the map to place the pin at your pickup or drop location.
        </Text>

        <Pressable
          accessibilityRole="button"
          disabled={confirming}
          onPress={() => void confirmLocation()}
          style={styles.confirmButton}
        >
          {confirming ? (
            <ActivityIndicator color={colors.white} />
          ) : null}

          <Text style={styles.confirmText}>
            {confirming ? 'Verifying location…' : 'Confirm location'}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.white,
  },
  header: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  backButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  title: {
    color: colors.black,
    fontSize: 20,
    fontWeight: '700',
  },
  mapArea: {
    minHeight: 260,
    flex: 1,
    overflow: 'hidden',
    backgroundColor: colors.greyLight,
  },
  centerMarker: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    alignItems: 'center',
    transform: [{ translateY: -18 }],
  },
  currentLocationButton: {
  position: 'absolute',
  right: 7,        // Adjust horizontally on this screen only
  bottom: 20, // Adjust vertically on this screen only
  zIndex: 10,
  width: 48,
  height: 48,
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 24,
  backgroundColor: colors.white,
  borderWidth: 1,
  borderColor: '#E5E7EB',
  },
  mapMessage: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    top: spacing.md,
    padding: spacing.sm,
    backgroundColor: colors.white,
    borderRadius: radii.md,
  },
  bottomPanel: {
    gap: spacing.sm,
    padding: spacing.lg,
  },
  helper: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  error: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  confirmButton: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.black,
  },
  confirmText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
