import {
  Bell,
  ArrowDownUp,
  ChevronRight,
  Clock3,
  Heart,
  Plus,
  UsersRound,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppState,
  Keyboard,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../../components/Icon';
import { useLocationSelection } from '../../components/location/LocationSelectionContext';
import type { BookingLocation } from '../../src/api/types';
import type {
  LocationTarget,
  RecentLocationReference,
} from '../../src/location/types';
import { getRecentLocations } from '../../src/location/recentLocations';
import { QuickActionCard } from '../../components/home/QuickActionCard';
import { RecentPlaceRow } from '../../components/home/RecentPlaceRow';
import { ServiceCategoryGrid } from '../../components/home/ServiceCategoryGrid';
import { useBookingSelection } from '../../components/booking/BookingSelectionContext';
import { RIDE_CATEGORIES } from '../../src/booking/rideSelection';
import { SectionHeading } from '../../components/home/SectionHeading';
import { TitaniumCard } from '../../components/home/TitaniumCard';
import { useTitaniumBalance } from '../../components/titanium/TitaniumBalanceContext';
import { getGreetingForTime } from '../../src/utils/greeting';

const quickActions = [
  { label: 'Multiple stops', icon: Plus, route: '/multi-stops' },
  { label: 'Schedule ride', icon: Clock3, route: '/schedule' },
  { label: 'Family booking', icon: UsersRound, route: '/family' },
  { label: 'Favourite places', icon: Heart, route: '/favourites' },
] as const;

function parseRouteParams(
  stopsParam: string | string[] | undefined,
  scheduledAtParam: string | string[] | undefined,
): {
  stops: BookingLocation[] | null;
  scheduledAt: string | undefined;
  error: string | null;
} {
  let stops: BookingLocation[] | null = null;
  let error: string | null = null;
  if (typeof stopsParam === 'string') {
    try {
      const savedStops: unknown = JSON.parse(stopsParam);
      if (
        Array.isArray(savedStops) &&
        savedStops.length <= 3 &&
        savedStops.every(
          (stop): stop is string => typeof stop === 'string' && stop.trim().length > 0,
        )
      ) {
        stops = savedStops.map((address) => ({ label: address, address }));
      }
    } catch {
      error = 'Could not load the saved stops. Please add them again.';
    }
  }
  return {
    stops,
    scheduledAt: typeof scheduledAtParam === 'string' ? scheduledAtParam : undefined,
    error,
  };
}

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { stops: stopsParam, scheduledAt: scheduledAtParam, category: categoryParam } =
    useLocalSearchParams<{ stops?: string; scheduledAt?: string; category?: string }>();
  const { pickup, drop, selectLocation, clearLocation, swapLocations } = useLocationSelection();
  const { selectedCategory, selectCategory, setScheduledAt: setSharedScheduledAt } =
    useBookingSelection();
  const { balance: titaniumBalance, refreshBalance } = useTitaniumBalance();
  useFocusEffect(
    useCallback(() => {
      void refreshBalance().catch((error: unknown) => {
        console.error('Could not refresh Titanium Points on Home.', error);
      });
    }, [refreshBalance]),
  );
  const routeParams = useMemo(
    () => parseRouteParams(stopsParam, scheduledAtParam),
    [scheduledAtParam, stopsParam],
  );
  const [greeting, setGreeting] = useState(() => getGreetingForTime(new Date()));
  const [recentPlaces, setRecentPlaces] = useState<RecentLocationReference[]>([]);
  const [bookingError, setBookingError] = useState<string | null>(routeParams.error);
  const [stops, setStops] = useState<BookingLocation[]>(routeParams.stops ?? []);
  const [scheduledAt, setScheduledAt] = useState<string | undefined>(routeParams.scheduledAt);
  const [recentPlacesError, setRecentPlacesError] = useState<string | null>(null);

  useEffect(() => {
    const refreshGreeting = () => setGreeting(getGreetingForTime(new Date()));
    let timer: ReturnType<typeof setTimeout>;
    const scheduleNextHour = () => {
      const now = new Date();
      const delay =
        (60 - now.getMinutes()) * 60_000 -
        now.getSeconds() * 1_000 -
        now.getMilliseconds() +
        50;
      timer = setTimeout(() => {
        refreshGreeting();
        scheduleNextHour();
      }, delay);
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshGreeting();
        clearTimeout(timer);
        scheduleNextHour();
      }
    });
    scheduleNextHour();
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (typeof categoryParam === 'string') {
      const category = RIDE_CATEGORIES.find((candidate) => candidate === categoryParam);
      if (category) selectCategory(category);
    }
  }, [categoryParam, selectCategory]);

  useEffect(() => {
    let active = true;
    void getRecentLocations()
      .then((locations) => {
        if (active) {
          setRecentPlaces(locations);
          setRecentPlacesError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setRecentPlacesError(
            error instanceof Error ? error.message : 'Could not load recent locations.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [pickup, drop]);

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (routeParams.stops) setStops(routeParams.stops);
      if (routeParams.scheduledAt) {
        setScheduledAt(routeParams.scheduledAt);
        setSharedScheduledAt(routeParams.scheduledAt);
      }
      if (routeParams.error) setBookingError(routeParams.error);
    });
  }, [routeParams, setSharedScheduledAt]);

  const openLocationPicker = (target: LocationTarget) => {
    Keyboard.dismiss();
    router.push({
      pathname: '/location-search',
      params: {
        target,
        category: selectedCategory,
        ...(stops.length > 0
          ? { stops: JSON.stringify(stops.map((stop) => stop.address)) }
          : {}),
        ...(scheduledAt ? { scheduledAt } : {}),
      },
    });
  };

  const selectRecentDestination = (place: RecentLocationReference) => {
    const location = {
      label: place.label,
      address: place.address,
      placeId: place.placeId,
      latitude: place.latitude,
      longitude: place.longitude,
    };
    selectLocation('drop', location);
    if (
      pickup &&
      Number.isFinite(pickup.latitude) &&
      Number.isFinite(pickup.longitude) &&
      Number.isFinite(location.latitude) &&
      Number.isFinite(location.longitude)
    ) {
      router.push({
        pathname: '/route-preview',
        params: {
          category: selectedCategory,
          ...(stops.length > 0
            ? { stops: JSON.stringify(stops.map((stop) => stop.address)) }
            : {}),
          ...(scheduledAt ? { scheduledAt } : {}),
        },
      });
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.brandWrap}>
          <Image
            accessibilityLabel="RAVERO"
            resizeMode="contain"
            source={require('../../assets/branding/ravero-wordmark.png')}
            style={styles.brandLogo}
          />
        </View>
        <Pressable
          accessibilityLabel="Open notifications"
          accessibilityRole="button"
          onPress={() => router.push('/notifications')}
          style={styles.headerAction}
        >
          <Icon color={colors.white} icon={Bell} size={20} />
        </Pressable>
      </View>
      <ScrollView
        style={styles.homeScroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 112 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.greeting}>
          <Text style={styles.greetingLabel}>{greeting}</Text>
          <Text style={styles.headline}>Where are you{'\n'}going?</Text>
        </View>

        <View style={styles.bookingCard}>
          <View style={styles.fieldColumn}>
            <View style={styles.fieldMarkerColumn}>
              <View style={styles.pickupMarker} />
              <View style={styles.routeDashes} />
              <View style={styles.dropMarker} />
            </View>
            <View style={styles.fields}>
              <View style={styles.pickupField}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openLocationPicker('pickup')}
                  style={styles.fieldCopy}
                >
                  <Text style={styles.fieldLabel}>PICKUP</Text>
                  <Text numberOfLines={1} style={styles.fieldValue}>
                    {pickup?.label ?? 'Choose pickup'}
                    {pickup?.address ? (
                      <Text style={styles.addressInline}> · {pickup.address}</Text>
                    ) : null}
                  </Text>
                </Pressable>
                {pickup ? (
                  <Pressable
                    accessibilityLabel="Clear pickup"
                    accessibilityRole="button"
                    onPress={() => clearLocation('pickup')}
                    style={styles.clearLocationButton}
                  >
                    <Icon color={colors.textSecondary} icon={X} size={17} />
                  </Pressable>
                ) : (
                  <Icon color={colors.textSecondary} icon={ChevronRight} size={17} />
                )}
              </View>
              <View style={styles.divider} />
              <View style={styles.destinationField}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openLocationPicker('drop')}
                  style={styles.fieldCopy}
                >
                  <Text style={styles.fieldLabel}>DROP</Text>
                  <Text numberOfLines={1} style={styles.destinationInput}>
                    {drop?.label ?? 'Where to?'}
                    {drop?.address ? (
                      <Text style={styles.addressInline}> · {drop.address}</Text>
                    ) : null}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Swap pickup and destination"
                  accessibilityRole="button"
                  disabled={!drop || !pickup}
                  onPress={swapLocations}
                  style={[styles.swapButton, (!drop || !pickup) && styles.swapDisabled]}
                >
                  <Icon
                    color={drop && pickup ? colors.black : '#AAAAAA'}
                    icon={ArrowDownUp}
                    size={17}
                  />
                </Pressable>
                {drop ? (
                  <Pressable
                    accessibilityLabel="Clear destination"
                    accessibilityRole="button"
                    onPress={() => clearLocation('drop')}
                    style={styles.clearLocationButton}
                  >
                    <Icon color={colors.textSecondary} icon={X} size={17} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <SectionHeading title="Choose a service category" />
          <ServiceCategoryGrid selected={selectedCategory} onSelect={selectCategory} />
          <Text style={styles.note}>
            Choose a category to see its available ride options after selecting your locations.
          </Text>
        </View>
        {bookingError ? (
          <Text accessibilityRole="alert" style={styles.bookingError}>
            {bookingError}
          </Text>
        ) : null}

        <View style={styles.section}>
          <SectionHeading title="Make it yours" />
          <View style={styles.quickGrid}>
            {quickActions.map((action) => (
              <QuickActionCard
                icon={action.icon}
                key={action.label}
                label={action.label}
                onPress={() =>
                  router.push({
                    pathname: action.route,
                    params: {
                      category: selectedCategory,
                      ...(drop ? { destination: drop.label } : {}),
                      ...(stops.length > 0
                        ? { stops: JSON.stringify(stops.map((stop) => stop.address)) }
                        : {}),
                      ...(scheduledAt ? { scheduledAt } : {}),
                    },
                  })
                }
              />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <SectionHeading
            action="See all"
            onAction={() => router.push('/favourites')}
            title="Recent places"
          />
          <View style={styles.recentList}>
            {recentPlaces.map((place) => (
              <RecentPlaceRow
                key={place.placeId}
                onPress={() => selectRecentDestination(place)}
                place={{
                  name: place.label || place.query || 'Recent location',
                  address: place.address,
                }}
              />
            ))}
          </View>
          {recentPlaces.length === 0 && !recentPlacesError ? (
            <Text style={styles.note}>Your recent locations will appear here.</Text>
          ) : null}
          {recentPlacesError ? (
            <Text accessibilityRole="alert" style={styles.locationNoticeText}>
              {recentPlacesError}
            </Text>
          ) : null}
        </View>

        <View style={styles.section}>
          <TitaniumCard
            balance={titaniumBalance}
            onPress={() => router.push('/titanium-points')}
          />
        </View>
        <Text style={styles.footerNote}>
          Ride requests are offered to eligible nearby Auto drivers. This development preview does not process online payments.
        </Text>
      </ScrollView>

    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.white,
  },
  homeScroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
  },
  header: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.black,
  },
  brandWrap: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  brandLogo: {
    width: 108,
    height: 24,
  },
  headerAction: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    borderRadius: 20,
    backgroundColor: 'transparent',
    marginLeft: spacing.sm,
  },
  locationNotice: {
    padding: spacing.md,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.greyLight,
  },
  locationNoticeText: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  greeting: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  greetingLabel: {
    marginBottom: spacing.sm,
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  headline: {
    color: colors.black,
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -1,
    lineHeight: 39,
  },
  bookingCard: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
  },
  fieldColumn: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.md,
  },
  fieldMarkerColumn: {
    width: 14,
    alignItems: 'center',
    paddingTop: 23,
    paddingBottom: 20,
  },
  pickupMarker: {
    width: 9,
    height: 9,
    borderWidth: 2,
    borderColor: colors.black,
    borderRadius: 5,
  },
  routeDashes: {
    height: 28,
    marginVertical: 3,
    borderLeftWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#B8B8B8',
  },
  dropMarker: {
    width: 9,
    height: 9,
    backgroundColor: colors.black,
  },
  fields: {
    flex: 1,
  },
  pickupField: {
    minHeight: 59,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  fieldCopy: {
    flex: 1,
  },
  fieldLabel: {
    marginBottom: 4,
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  fieldValue: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
  },
  addressInline: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '400',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  destinationField: {
    minHeight: 59,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  destinationInput: {
    minHeight: 27,
    padding: 0,
    color: colors.black,
    fontSize: 14,
    fontWeight: '600',
  },
  swapButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
  },
  swapDisabled: {
    backgroundColor: colors.greyLight,
  },
  clearLocationButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: colors.greyLight,
  },
  section: {
    marginTop: spacing.xl,
  },
  note: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 10,
    lineHeight: 15,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  recentList: {
    marginTop: -spacing.sm,
  },
  footerNote: {
    marginTop: spacing.lg,
    color: colors.textSecondary,
    textAlign: 'center',
    fontSize: 11,
  },
  bookingError: {
    marginTop: spacing.md,
    color: colors.black,
    fontSize: 12,
    lineHeight: 17,
  },
  pressed: {
    opacity: 0.72,
  },
});
