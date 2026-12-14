import * as Location from 'expo-location';
import { ArrowLeft, MapPin } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { PROVIDER_GOOGLE, type Region } from 'react-native-maps';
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
import { LiveLocationIcon } from '../components/location/LiveLocationIcon';

const INITIAL_REGION: Region = {
  latitude: 17.385,
  longitude: 78.4867,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

export default function LocationMapScreen() {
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
  const target: LocationTarget = params.target === 'drop' ? 'drop' : 'pickup';
  const { pickup, drop, selectLocation } = useLocationSelection();
  const {
    selectedCategory,
    selectedServiceTypeCode,
    selectCategory,
  } = useBookingSelection();
  const mapRef = useRef<MapView>(null);
  const initialCoordinates = getInitialMapCoordinates(
    target,
    pickup,
    drop,
    params.latitude,
    params.longitude,
  );
  const initialRegion: Region = initialCoordinates
    ? {
        ...initialCoordinates,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      }
    : INITIAL_REGION;
  const [center, setCenter] = useState({
    latitude: initialRegion.latitude,
    longitude: initialRegion.longitude,
  });
  const [confirming, setConfirming] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const region: Region = {
      latitude: initialRegion.latitude,
      longitude: initialRegion.longitude,
      latitudeDelta: initialRegion.latitudeDelta,
      longitudeDelta: initialRegion.longitudeDelta,
    };
    mapRef.current?.animateToRegion(region, 0);
  }, [
    initialRegion.latitude,
    initialRegion.latitudeDelta,
    initialRegion.longitude,
    initialRegion.longitudeDelta,
    target,
  ]);

  const moveToCurrentLocation = async () => {
    setLocating(true);
    setMessage(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setMessage('Location access is required to center the map on your position.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const region: Region = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };
      setCenter({ latitude: region.latitude, longitude: region.longitude });
      mapRef.current?.animateToRegion(region, 500);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not determine your location.');
    } finally {
      setLocating(false);
    }
  };

  const confirmLocation = async () => {
    setConfirming(true);
    setMessage(null);
    try {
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
        await saveRecentLocation(confirmation.location);
      } catch (error) {
        console.error('Could not save the selected map location.', error);
      }
      selectLocation(target, confirmation.location);
      const selectedCategoryParam = typeof params.category === 'string'
        ? RIDE_CATEGORIES.find((category) => category === params.category)
        : undefined;
      if (
        selectedCategoryParam &&
        selectedCategoryParam !== selectedCategory
      ) {
        selectCategory(selectedCategoryParam);
      }
      if (confirmation.destination === 'return-to-existing-flow') {
        if (params.returnTo === 'ride-selection') {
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
      } else {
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
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not verify the selected map location.');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityLabel="Back" accessibilityRole="button" onPress={() => router.back()} style={styles.backButton}>
          <Icon icon={ArrowLeft} size={22} />
        </Pressable>
        <Text style={styles.title}>Set location on map</Text>
      </View>
      <View style={styles.mapArea}>
        <MapView
          ref={mapRef}
          provider={PROVIDER_GOOGLE}
          initialRegion={initialRegion}
          showsUserLocation
          showsMyLocationButton={false}
          userLocationAnnotationTitle="Your location"
          onRegionChange={(region) => setCenter({ latitude: region.latitude, longitude: region.longitude })}
          onRegionChangeComplete={setCenter}
          style={StyleSheet.absoluteFill}
        />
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
        <View pointerEvents="none" style={styles.centerMarker}>
          <Icon color={colors.black} icon={MapPin} size={36} />
        </View>
      </View>
      <View style={styles.bottomPanel}>
        {message ? <Text accessibilityRole="alert" style={styles.error}>{message}</Text> : null}
        <Text style={styles.helper}>Move the map to place the pin at your pickup or drop location.</Text>
        <Pressable
          accessibilityRole="button"
          disabled={confirming}
          onPress={() => void confirmLocation()}
          style={({ pressed }) => [styles.confirmButton, confirming && styles.confirmDisabled, pressed && styles.pressed]}
        >
          {confirming ? <ActivityIndicator color={colors.white} /> : null}
          <Text style={styles.confirmText}>{confirming ? 'Verifying location…' : 'Confirm location'}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm },
  title: { color: colors.black, fontSize: 20, fontWeight: '700' },
  mapArea: { minHeight: 260, flex: 1, overflow: 'hidden', backgroundColor: colors.greyLight },
  currentLocationButton: {
    position: 'absolute',
    right: 72,
    bottom: spacing.md,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  centerMarker: { position: 'absolute', left: 0, right: 0, top: '50%', alignItems: 'center', transform: [{ translateY: -18 }] },
  bottomPanel: { gap: spacing.sm, padding: spacing.lg },
  helper: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  error: { color: colors.textSecondary, fontSize: 13 },
  confirmButton: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: radii.md, backgroundColor: colors.black },
  confirmDisabled: { opacity: 0.55 },
  confirmText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.75 },
});
