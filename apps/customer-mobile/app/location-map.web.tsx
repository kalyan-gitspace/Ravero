
import { ArrowLeft, MapPin } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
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
import { customerApi } from '../src/api/client';
import type { LocationTarget } from '../src/location/types';
import { saveRecentLocation } from '../src/location/recentLocations';
import {
  loadGoogleMaps,
  type GoogleMapInstance,
} from '../src/maps/googleMapsLoader.web';

const INITIAL_CENTER = { lat: 17.385, lng: 78.4867 };
const MAP_CONTAINER_ID = 'ravero-google-location-map';

export default function LocationMapWebScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ target?: string }>();

  const target: LocationTarget =
    params.target === 'drop' ? 'drop' : 'pickup';

  const { selectLocation } = useLocationSelection();

  const [center, setCenter] = useState(INITIAL_CENTER);
  const [confirming, setConfirming] = useState(false);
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
          center: INITIAL_CENTER,
          zoom: 13,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });

        map.addListener('idle', () => {
          if (!active || !map) return;

          const position = map.getCenter();

          if (position) {
            setCenter({
              lat: position.lat(),
              lng: position.lng(),
            });
          }
        });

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
    };
  }, []);

  const confirmLocation = async () => {
    setConfirming(true);
    setMessage(null);

    try {
      const location = await customerApi.reverseGeocode(
        center.lat,
        center.lng,
      );

      await saveRecentLocation(location, 'Map location');
      selectLocation(target, location);
      router.dismiss(2);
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
