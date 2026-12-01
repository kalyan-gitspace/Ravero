import {
  ArrowLeft,
  ArrowLeftRight,
  Banknote,
  CalendarDays,
  Check,
  Clock3,
  QrCode,
} from 'lucide-react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type ImageSourcePropType,
  type PointerEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { useBookingSelection } from '../components/booking/BookingSelectionContext';
import { LiquidGlassLayer } from '../components/LiquidGlassLayer';
import { RouteMap } from '../components/maps/RouteMap';
import { useLocationSelection } from '../components/location/LocationSelectionContext';
import { customerApi } from '../src/api/client';
import type { BookingEstimate, BookingLocation, MapRoute, SelectedLocation } from '../src/api/types';
import {
  createRideBookingRequest,
  isSupportedRideCategory,
  selectShortestValidRoute,
} from '../src/booking/ridePreview';
import {
  RIDE_CATEGORIES,
  type RideCategory,
  type RideServiceTypeCode,
} from '../src/booking/rideSelection';

type RideProduct = {
  code: RideServiceTypeCode;
  category: RideCategory;
  name: string;
  detail: string;
  image: ImageSourcePropType;
};

const rideProducts: RideProduct[] = [
  {
    code: 'AUTO',
    category: 'Auto',
    name: 'Auto',
    detail: 'Three-wheeler',
    image: require('../assets/category-auto.jpeg'),
  },
  {
    code: 'CAB_ECO_NON_AC',
    category: 'Cab',
    name: 'Ravero-Eco Non AC',
    detail: 'Cab · Non AC',
    image: require('../assets/category-cab.jpeg'),
  },
  {
    code: 'CAB_ECO_AC',
    category: 'Cab',
    name: 'Ravero-Eco AC',
    detail: 'Cab · AC',
    image: require('../assets/category-cab.jpeg'),
  },
  {
    code: 'CAB_PREMIUM_NON_AC',
    category: 'Cab',
    name: 'Premium Non AC',
    detail: 'Cab · Premium · Non AC',
    image: require('../assets/category-cab.jpeg'),
  },
  {
    code: 'CAB_PREMIUM_AC',
    category: 'Cab',
    name: 'Premium AC',
    detail: 'Cab · Premium · AC',
    image: require('../assets/category-cab.jpeg'),
  },
  {
    code: 'CAB_XL_NON_AC',
    category: 'Cab',
    name: 'Ravero-XL Non AC',
    detail: 'Cab · Extra space · Non AC',
    image: require('../assets/category-cab.jpeg'),
  },
  {
    code: 'CAB_XL_AC',
    category: 'Cab',
    name: 'Ravero-XL AC',
    detail: 'Cab · Extra space · AC',
    image: require('../assets/category-cab.jpeg'),
  },
  {
    code: 'RENTALS',
    category: 'Rentals',
    name: 'Rentals',
    detail: 'Tariff setup pending',
    image: require('../assets/category-rentals.jpeg'),
  },
  {
    code: 'PACKAGE',
    category: 'Package',
    name: 'Package',
    detail: 'Tariff setup pending',
    image: require('../assets/category-package.jpeg'),
  },
  {
    code: 'SCHEDULE',
    category: 'Schedule',
    name: 'Schedule',
    detail: 'Tariff setup pending',
    image: require('../assets/category-schedule.jpeg'),
  },
  {
    code: 'TRANSPORT',
    category: 'Transport',
    name: 'Transport',
    detail: 'Tariff setup pending',
    image: require('../assets/category-transport.jpeg'),
  },
  {
    code: 'MACHINERY',
    category: 'Machinery',
    name: 'Machinery',
    detail: 'Tariff setup pending',
    image: require('../assets/category-machinery.png'),
  },
  {
    code: 'OUTSTATION',
    category: 'Outstation',
    name: 'Outstation',
    detail: 'Tariff setup pending',
    image: require('../assets/category-outstation.png'),
  },
];

type RouteSnapshot = { key: string; route: MapRoute | null; error: string | null };
type FareSnapshot = {
  key: string;
  estimates: Partial<Record<RideServiceTypeCode, BookingEstimate>>;
  errors: Partial<Record<RideServiceTypeCode, string>>;
};

function isRideCategory(value: string | string[] | undefined): value is RideCategory {
  return typeof value === 'string' && RIDE_CATEGORIES.some((category) => category === value);
}

function readStops(
  value: string | string[] | undefined,
): { stops: BookingLocation[]; error: string | null } {
  if (value === undefined) return { stops: [], error: null };
  if (typeof value !== 'string') {
    return { stops: [], error: 'Could not load the saved stops. Please add them again.' };
  }
  try {
    const addresses: unknown = JSON.parse(value);
    if (
      Array.isArray(addresses) &&
      addresses.length <= 3 &&
      addresses.every((address) => typeof address === 'string' && address.trim().length > 0)
    ) {
      return {
        stops: addresses.map((address: string) => ({ label: address, address })),
        error: null,
      };
    }
  } catch {
    return { stops: [], error: 'Could not load the saved stops. Please add them again.' };
  }
  return { stops: [], error: 'Could not load the saved stops. Please add them again.' };
}

function hasValidCoordinates(location: SelectedLocation | null): location is SelectedLocation {
  return Boolean(
    location &&
      Number.isFinite(location.latitude) &&
      location.latitude >= -90 &&
      location.latitude <= 90 &&
      Number.isFinite(location.longitude) &&
      location.longitude >= -180 &&
      location.longitude <= 180,
  );
}

function money(amount: number): string {
  return `₹${amount.toFixed(2)}`;
}

function locationValue(location: SelectedLocation | null): string {
  if (!location) return 'Choose location';
  const addressParts = location.address
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const name = location.label.trim() || addressParts[0] || 'Choose location';
  const shortAddress = addressParts.find(
    (part) => part.toLocaleLowerCase() !== name.toLocaleLowerCase(),
  );
  return shortAddress ? `${name} · ${shortAddress}` : name;
}

export default function RoutePreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const params = useLocalSearchParams<{
    category?: string;
    stops?: string;
    scheduledAt?: string;
  }>();
  const { pickup, drop, clearLocation, swapLocations } = useLocationSelection();
  const {
    selectedCategory,
    selectedServiceTypeCode,
    paymentMethod,
    scheduledAt: sharedScheduledAt,
    selectCategory,
    selectServiceType,
    setScheduledAt,
  } = useBookingSelection();
  const stopResult = useMemo(() => readStops(params.stops), [params.stops]);
  const scheduledAt = typeof params.scheduledAt === 'string'
    ? params.scheduledAt
    : sharedScheduledAt ?? undefined;
  const selectedProduct = rideProducts.find((product) => product.code === selectedServiceTypeCode);
  const isFareSupported = isSupportedRideCategory(selectedServiceTypeCode);
  const [routeSnapshot, setRouteSnapshot] = useState<RouteSnapshot | null>(null);
  const [fareSnapshot, setFareSnapshot] = useState<FareSnapshot | null>(null);
  const [fareRefreshCount, setFareRefreshCount] = useState(0);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [breakdownProductCode, setBreakdownProductCode] = useState<RideServiceTypeCode | null>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [sheetTop] = useState(() => new Animated.Value(height * 0.35));
  const [pageViewportWidth, setPageViewportWidth] = useState(0);
  const footerBlurTarget = useRef<ComponentRef<typeof View>>(null);
  const bookingInFlight = useRef(false);
  const idempotencyKey = useRef<string | null>(null);
  const routeRequestId = useRef(0);
  const fareRequestId = useRef(0);
  const sheetTopRef = useRef(height * 0.35);
  const sheetTouch = useRef<{
    startY: number;
    startTop: number;
    lastY: number;
    lastTime: number;
    velocity: number;
  } | null>(null);
  const sheetPointerActive = useRef(false);
  const expandedRef = useRef(false);
  const snapPoints = useRef({ expanded: 0, collapsed: height * 0.35 });
  const fareRefreshKey = useRef<string | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const scrollOffset = useRef(0);
  const breakdownScrollOffset = useRef(0);
  const [breakdownAnimation] = useState(() => new Animated.Value(0));
  const pickupLatitude = pickup?.latitude;
  const pickupLongitude = pickup?.longitude;
  const dropLatitude = drop?.latitude;
  const dropLongitude = drop?.longitude;
  const routeKey = `${pickupLatitude ?? ''}:${pickupLongitude ?? ''}>${dropLatitude ?? ''}:${dropLongitude ?? ''}`;
  const hasBothLocations = hasValidCoordinates(pickup) && hasValidCoordinates(drop);
  const selectedRoute = routeSnapshot?.key === routeKey ? routeSnapshot.route : null;
  const routeLoading = hasBothLocations && routeSnapshot?.key !== routeKey;
  const routeError = !hasBothLocations
    ? 'Choose both a pickup and destination to preview a route.'
    : routeSnapshot?.key === routeKey
      ? routeSnapshot.error
      : null;
  const bookingRequest = useMemo(
    () =>
      pickup && drop
        ? createRideBookingRequest(
            selectedServiceTypeCode,
            pickup,
            drop,
            stopResult.stops,
            scheduledAt,
          )
        : null,
    [drop, pickup, scheduledAt, selectedServiceTypeCode, stopResult.stops],
  );
  const fareKey = selectedRoute
    ? `${routeKey}:${selectedRoute.fareRouteToken}:${fareRefreshCount}`
    : null;
  const fareSnapshotIsCurrent = Boolean(fareKey && fareSnapshot?.key === fareKey);
  const estimates = fareSnapshotIsCurrent ? fareSnapshot?.estimates ?? {} : {};
  const estimateErrors = fareSnapshotIsCurrent ? fareSnapshot?.errors ?? {} : {};
  const estimate = estimates[selectedServiceTypeCode] ?? null;
  const estimateError = estimateErrors[selectedServiceTypeCode] ?? null;
  const estimateLoading = Boolean(
    isFareSupported &&
      selectedRoute &&
      fareKey &&
      (!fareSnapshotIsCurrent || (!estimate && !estimateError)),
  );
  const fareIsCurrent = Boolean(
    estimate &&
      fareSnapshotIsCurrent,
  );
  const footerBottomPadding = Math.max(insets.bottom, spacing.sm);
  const footerHeight = footerBottomPadding + spacing.sm * 2 + 42 + 48;
  const collapsedSheetTop = headerHeight + Math.max(0, height - headerHeight) * 0.35;
  const breakdownProduct = breakdownProductCode
    ? rideProducts.find((product) => product.code === breakdownProductCode) ?? null
    : null;
  const breakdownEstimate = breakdownProductCode
    ? estimates[breakdownProductCode] ?? null
    : null;
  const breakdownError = breakdownProductCode
    ? estimateErrors[breakdownProductCode] ?? null
    : null;
  const breakdownDistanceItems = breakdownEstimate?.distanceBreakdown?.filter(
    (item) => !item.label.toLowerCase().includes('fixed fare'),
  ) ?? [];

  const startSheetDrag = (pageY: number) => {
    sheetTop.stopAnimation((value) => {
      sheetTopRef.current = value;
      if (sheetTouch.current) sheetTouch.current.startTop = value;
    });
    sheetTouch.current = {
      startY: pageY,
      startTop: sheetTopRef.current,
      lastY: pageY,
      lastTime: Date.now(),
      velocity: 0,
    };
  };

  const moveSheetDrag = (pageY: number) => {
    const touch = sheetTouch.current;
    if (!touch) return;
    const now = Date.now();
    const elapsed = Math.max(1, now - touch.lastTime);
    touch.velocity = ((pageY - touch.lastY) / elapsed) * 1000;
    touch.lastY = pageY;
    touch.lastTime = now;
    const { expanded, collapsed } = snapPoints.current;
    const nextTop = Math.max(
      expanded,
      Math.min(collapsed, touch.startTop + pageY - touch.startY),
    );
    sheetTopRef.current = nextTop;
    sheetTop.setValue(nextTop);
  };

  const finishSheetDrag = () => {
    const touch = sheetTouch.current;
    if (!touch) return;
    sheetTouch.current = null;
    const { expanded, collapsed } = snapPoints.current;
    const middle = (expanded + collapsed) / 2;
    const shouldExpand =
      touch.velocity < -550 ||
      (Math.abs(touch.velocity) <= 550 && sheetTopRef.current < middle);
    const target = shouldExpand ? expanded : collapsed;
    expandedRef.current = shouldExpand;
    sheetTopRef.current = target;
    Animated.spring(sheetTop, {
      toValue: target,
      useNativeDriver: false,
      damping: 26,
      stiffness: 280,
      overshootClamping: true,
    }).start();
  };

  const handleSheetTouchStart = (event: GestureResponderEvent) => {
    startSheetDrag(event.nativeEvent.pageY);
  };
  const handleSheetTouchMove = (event: GestureResponderEvent) => {
    moveSheetDrag(event.nativeEvent.pageY);
  };
  const handleSheetTouchEnd = () => finishSheetDrag();
  const handleSheetPointerDown = (event: PointerEvent) => {
    const pointerType = event.nativeEvent.pointerType;
    if (pointerType !== 'mouse' && pointerType !== 'pen') return;
    sheetPointerActive.current = true;
    event.preventDefault();
    startSheetDrag(event.nativeEvent.pageY);
  };
  const handleSheetPointerMove = (event: PointerEvent) => {
    if (sheetPointerActive.current) moveSheetDrag(event.nativeEvent.pageY);
  };
  const handleSheetPointerEnd = () => {
    if (!sheetPointerActive.current) return;
    sheetPointerActive.current = false;
    finishSheetDrag();
  };

  useEffect(() => {
    if (headerHeight <= 0) return;
    const expanded = headerHeight;
    const collapsed = headerHeight + Math.max(0, height - headerHeight) * 0.35;
    snapPoints.current = { expanded, collapsed };
    const target = expandedRef.current ? expanded : collapsed;
    sheetTopRef.current = target;
    sheetTop.setValue(target);
  }, [headerHeight, height, sheetTop]);

  useEffect(() => {
    if (isRideCategory(params.category)) selectCategory(params.category);
  }, [params.category, selectCategory]);

  useEffect(() => {
    const requestId = ++routeRequestId.current;
    if (
      typeof pickupLatitude !== 'number' ||
      typeof pickupLongitude !== 'number' ||
      typeof dropLatitude !== 'number' ||
      typeof dropLongitude !== 'number' ||
      !hasBothLocations
    ) return;
    let active = true;
    idempotencyKey.current = null;
    void customerApi
      .computeRoute(
        { latitude: pickupLatitude, longitude: pickupLongitude },
        { latitude: dropLatitude, longitude: dropLongitude },
      )
      .then((result) => {
        if (!active || requestId !== routeRequestId.current) return;
        const shortestRoute = selectShortestValidRoute(result);
        setRouteSnapshot({
          key: routeKey,
          route: shortestRoute,
          error: result.length === 0
            ? 'No road route was found for these locations.'
            : shortestRoute
              ? null
              : 'No valid road route was found for these locations.',
        });
      })
      .catch((error: unknown) => {
        if (!active || requestId !== routeRequestId.current) return;
        setRouteSnapshot({
          key: routeKey,
          route: null,
          error: error instanceof Error ? error.message : 'Could not calculate the route.',
        });
      });
    return () => {
      active = false;
    };
  }, [dropLatitude, dropLongitude, hasBothLocations, pickupLatitude, pickupLongitude, routeKey]);

  useEffect(() => {
    const requestId = ++fareRequestId.current;
    if (
      !selectedRoute ||
      !pickup ||
      !drop ||
      !hasValidCoordinates(pickup) ||
      !hasValidCoordinates(drop) ||
      !fareKey
    ) return;

    let active = true;
    const supportedProducts = rideProducts.filter((product) => isSupportedRideCategory(product.code));
    const requests = supportedProducts.map(async (product) => {
      const request = createRideBookingRequest(
        product.code,
        pickup,
        drop,
        stopResult.stops,
        scheduledAt,
      );
      if (!request) {
        return {
          code: product.code,
          error: 'Tariff setup pending for this ride category.',
        };
      }
      try {
        return {
          code: product.code,
          estimate: await customerApi.estimateBooking(request, selectedRoute.fareRouteToken),
        };
      } catch (error) {
        return {
          code: product.code,
          error: error instanceof Error ? error.message : 'Could not load a fare estimate.',
        };
      }
    });

    void Promise.all(requests).then((results) => {
      if (!active || requestId !== fareRequestId.current) return;
      const nextEstimates: Partial<Record<RideServiceTypeCode, BookingEstimate>> = {};
      const nextErrors: Partial<Record<RideServiceTypeCode, string>> = {};
      for (const result of results) {
        if ('estimate' in result && result.estimate) nextEstimates[result.code] = result.estimate;
        else if ('error' in result) nextErrors[result.code] = result.error;
      }
      setFareSnapshot({ key: fareKey, estimates: nextEstimates, errors: nextErrors });
    });

    return () => {
      active = false;
    };
  }, [drop, fareKey, hasBothLocations, pickup, scheduledAt, selectedRoute, stopResult.stops]);

  useEffect(() => {
    if (!selectedRoute || !estimate || !fareKey) return;
    const remaining = Date.parse(estimate.expiresAt) - Date.now();
    const timer = setTimeout(() => {
      if (fareRefreshKey.current === fareKey) return;
      fareRefreshKey.current = fareKey;
      setFareRefreshCount((count) => count + 1);
    }, Number.isFinite(remaining) ? Math.max(0, remaining) + 50 : 0);
    return () => clearTimeout(timer);
  }, [estimate, fareKey, selectedRoute]);

  const handleBackToHome = () => {
    bookingInFlight.current = false;
    idempotencyKey.current = null;
    setBookingError(null);
    setBookingLoading(false);
    setBreakdownProductCode(null);
    setRouteSnapshot(null);
    setFareSnapshot(null);
    clearLocation('pickup');
    clearLocation('drop');
    setScheduledAt(null);
    router.replace('/(tabs)');
  };

  const openLocationPicker = (target: 'pickup' | 'drop') => {
    idempotencyKey.current = null;
    setBookingError(null);
    router.push({
      pathname: '/location-search',
      params: {
        target,
        returnTo: 'ride-selection',
        category: selectedCategory,
        ...(typeof params.stops === 'string' ? { stops: params.stops } : {}),
        ...(scheduledAt ? { scheduledAt } : {}),
      },
    });
  };

  const openBreakdown = (code: RideServiceTypeCode) => {
    breakdownScrollOffset.current = scrollOffset.current;
    breakdownAnimation.setValue(0);
    setBreakdownProductCode(code);
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      Animated.timing(breakdownAnimation, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
    });
  };

  const closeBreakdown = () => {
    Animated.timing(breakdownAnimation, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      setBreakdownProductCode(null);
      requestAnimationFrame(() =>
        scrollRef.current?.scrollTo({ y: breakdownScrollOffset.current, animated: false }),
      );
    });
  };

  const handleCreateBooking = async () => {
    if (
      !hasBothLocations ||
      !pickup ||
      !drop ||
      !bookingRequest ||
      !selectedProduct ||
      !isFareSupported ||
      !selectedRoute ||
      !estimate ||
      !fareIsCurrent ||
      paymentMethod !== 'CASH' ||
      routeLoading ||
      estimateLoading ||
      bookingLoading ||
      bookingInFlight.current
    ) {
      return;
    }
    if (!pickup.label.trim() || !drop.label.trim() || stopResult.error) {
      setBookingError(stopResult.error ?? 'Choose valid pickup and destination locations before booking.');
      return;
    }
    if (Date.parse(estimate.expiresAt) <= Date.now()) {
      setFareSnapshot(null);
      setFareRefreshCount((count) => count + 1);
      setBookingError('The fare estimate expired. Refreshing it before booking.');
      return;
    }

    bookingInFlight.current = true;
    idempotencyKey.current ??=
      `customer-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
    setBookingLoading(true);
    setBookingError(null);
    try {
      await customerApi.createBooking(
        bookingRequest,
        selectedRoute.fareRouteToken,
        idempotencyKey.current,
      );
      idempotencyKey.current = null;
      router.push('/(tabs)/bookings');
    } catch (error) {
      setBookingError(error instanceof Error ? error.message : 'Could not book this ride.');
    } finally {
      bookingInFlight.current = false;
      setBookingLoading(false);
    }
  };

  const openSchedule = () => {
    router.push({
      pathname: '/schedule',
      params: {
        returnTo: 'ride-selection',
        ...(drop ? { destination: drop.label } : {}),
        ...(typeof params.stops === 'string' ? { stops: params.stops } : {}),
        ...(scheduledAt ? { scheduledAt } : {}),
      },
    });
  };

  const bookingDisabled = Boolean(
    !hasBothLocations ||
      !bookingRequest ||
      !selectedProduct ||
      !isFareSupported ||
      !selectedRoute ||
      !fareIsCurrent ||
      paymentMethod !== 'CASH' ||
      routeLoading ||
      estimateLoading ||
      routeError ||
      stopResult.error ||
      bookingLoading,
  );
  const bookingLabel = selectedProduct?.code === 'AUTO'
    ? 'Book Auto'
    : selectedProduct?.category === 'Cab'
      ? 'Book Cab'
      : `Book ${selectedProduct?.category ?? selectedCategory}`;

  return (
    <View style={styles.screen}>
      <View style={[styles.mobileFrame, Platform.OS === 'web' && styles.webFrame]}>
        <View
          onLayout={(event) => {
            const nextHeight = event.nativeEvent.layout.height;
            setHeaderHeight((current) => current === nextHeight ? current : nextHeight);
          }}
          style={[styles.locationHeaderWrap, { paddingTop: insets.top + spacing.xs }]}
        >
          <View style={styles.locationHeader}>
            <Pressable
              accessibilityLabel="Back to Home and clear locations"
              accessibilityRole="button"
              onPress={handleBackToHome}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <BlurView intensity={24} pointerEvents="none" tint="light" style={StyleSheet.absoluteFill} />
              <Icon color={colors.black} icon={ArrowLeft} size={19} />
            </Pressable>
            <Pressable
              accessibilityLabel={`Edit pickup: ${locationValue(pickup)}`}
              accessibilityRole="button"
              onPress={() => openLocationPicker('pickup')}
              style={({ pressed }) => [styles.locationGlass, pressed && styles.pressed]}
            >
              <BlurView intensity={24} pointerEvents="none" tint="light" style={StyleSheet.absoluteFill} />
              <Text style={styles.locationCaption}>PICKUP</Text>
              <Text ellipsizeMode="tail" numberOfLines={1} style={styles.locationValue}>
                {locationValue(pickup)}
              </Text>
            </Pressable>
            <Pressable
              accessibilityLabel={`Edit destination: ${locationValue(drop)}`}
              accessibilityRole="button"
              onPress={() => openLocationPicker('drop')}
              style={({ pressed }) => [styles.locationGlass, pressed && styles.pressed]}
            >
              <BlurView intensity={24} pointerEvents="none" tint="light" style={StyleSheet.absoluteFill} />
              <Text style={styles.locationCaption}>DESTINATION</Text>
              <Text ellipsizeMode="tail" numberOfLines={1} style={styles.locationValue}>
                {locationValue(drop)}
              </Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Swap pickup and destination"
              accessibilityRole="button"
              accessibilityState={{ disabled: !pickup && !drop }}
              disabled={!pickup && !drop}
              onPress={() => {
                idempotencyKey.current = null;
                setBookingError(null);
                swapLocations();
              }}
              style={({ pressed }) => [
                styles.swapButton,
                !pickup && !drop && styles.swapButtonDisabled,
                pressed && styles.pressed,
              ]}
            >
              <BlurView intensity={24} pointerEvents="none" tint="light" style={StyleSheet.absoluteFill} />
              <Icon color={colors.black} icon={ArrowLeftRight} size={16} />
            </Pressable>
          </View>
        </View>

        <View style={[styles.mapArea, { height: collapsedSheetTop }]}>
          {hasBothLocations && selectedRoute && pickup && drop ? (
            <RouteMap
              destination={drop}
              destinationLabel={drop.label}
              origin={pickup}
              originLabel={pickup.label}
              route={selectedRoute}
            />
          ) : (
            <View style={styles.mapLoading}>
              {routeLoading ? (
                <ActivityIndicator color={colors.black} size="large" />
              ) : (
                <Text style={styles.mapStatus}>{routeError ?? 'Route preview unavailable.'}</Text>
              )}
            </View>
          )}
        </View>

        <Animated.View style={[styles.sheet, { top: sheetTop }]}>
          <BlurTargetView ref={footerBlurTarget} style={styles.sheetBackground}>
            <View
              onPointerCancel={handleSheetPointerEnd}
              onPointerDown={handleSheetPointerDown}
              onPointerMove={handleSheetPointerMove}
              onPointerUp={handleSheetPointerEnd}
              onTouchCancel={handleSheetTouchEnd}
              onTouchEnd={handleSheetTouchEnd}
              onTouchMove={handleSheetTouchMove}
              onTouchStart={handleSheetTouchStart}
              style={styles.sheetHeader}
            >
              <View style={styles.dragHandleArea}>
                <View style={styles.dragHandle} />
              </View>
              <View style={styles.headingRow}>
                <View style={styles.headingCopy}>
                  <Text style={styles.title}>Choose your ride</Text>
                  <Text style={styles.routeSummary}>
                    {selectedRoute
                      ? `Shortest route · ${selectedRoute.distanceKm.toFixed(1)} km · ${Math.ceil(selectedRoute.durationMinutes)} min`
                      : routeLoading
                        ? 'Finding the shortest road route…'
                        : 'Road route unavailable'}
                  </Text>
                </View>
                {scheduledAt ? (
                  <View style={styles.scheduledTag}>
                    <Icon color={colors.black} icon={Clock3} size={13} />
                    <Text style={styles.scheduledTagText}>Scheduled</Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.tripDetails}>
                <Text style={styles.tripDetail}>
                  <Text style={styles.tripDetailLabel}>FROM </Text>
                  {pickup?.address.trim() || pickup?.label || 'Choose pickup'}
                </Text>
                <Text style={styles.tripDetail}>
                  <Text style={styles.tripDetailLabel}>TO </Text>
                  {drop?.address.trim() || drop?.label || 'Choose destination'}
                </Text>
              </View>
            </View>
          <ScrollView
            ref={scrollRef}
            style={styles.sheetScroll}
            contentContainerStyle={[styles.sheetContent, { paddingBottom: footerHeight + spacing.lg }]}
            onScroll={(event) => {
              scrollOffset.current = event.nativeEvent.contentOffset.y;
            }}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
          >
            {routeError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>{routeError}</Text>
            ) : null}
            {stopResult.error ? (
              <Text accessibilityRole="alert" style={styles.errorText}>{stopResult.error}</Text>
            ) : null}
            {bookingError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>{bookingError}</Text>
            ) : null}

            <View
              onLayout={(event) => {
                const nextWidth = event.nativeEvent.layout.width;
                setPageViewportWidth((current) => current === nextWidth ? current : nextWidth);
              }}
              style={styles.pageViewport}
            >
              <Animated.View
                style={[
                  styles.pageTrack,
                  {
                    width: pageViewportWidth * 2,
                    transform: [
                      {
                        translateX: breakdownAnimation.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, -pageViewportWidth],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <View style={[styles.pageColumn, { width: pageViewportWidth }]}>
                <View accessibilityRole="radiogroup" style={styles.productList}>
                  {rideProducts.map((product) => {
                    const isSelected = selectedServiceTypeCode === product.code;
                    const supported = isSupportedRideCategory(product.code);
                    const productEstimate = estimates[product.code];
                    const productError = estimateErrors[product.code];
                    const productFare = productEstimate
                      ? money(productEstimate.totalAmount)
                      : supported
                        ? productError
                          ? 'Estimate unavailable'
                          : 'Calculating…'
                        : 'Tariff setup pending';
                    return (
                      <View
                        key={product.code}
                        style={[
                          styles.productCard,
                          isSelected && styles.productCardSelected,
                          !supported && styles.productCardUnavailable,
                        ]}
                      >
                        <Pressable
                          accessibilityLabel={`${product.name}, ${productFare}`}
                          accessibilityRole="radio"
                          accessibilityState={{ disabled: !supported, selected: isSelected }}
                          disabled={!supported}
                          onPress={() => {
                            selectServiceType(product.code);
                            idempotencyKey.current = null;
                            setBookingError(null);
                          }}
                          style={({ pressed }) => [
                            styles.productCardMain,
                            pressed && styles.pressed,
                          ]}
                        >
                          <View style={styles.vehicleImageFrame}>
                            <Image source={product.image} resizeMode="contain" style={styles.vehicleImage} />
                          </View>
                          <View style={styles.productCopy}>
                            <Text style={styles.productName}>{product.name}</Text>
                            <Text style={styles.productDetail}>
                              {supported ? product.detail : 'Tariff setup pending'}
                            </Text>
                          </View>
                          <View style={styles.productPrice}>
                            <View style={styles.productPriceTop}>
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.productFare,
                                  !supported && styles.pendingFare,
                                  productError && styles.pendingFare,
                                ]}
                              >
                                {productFare}
                              </Text>
                              <View style={[styles.selectionMark, isSelected && styles.selectionMarkSelected]}>
                                {isSelected ? <Icon color={colors.white} icon={Check} size={12} /> : null}
                              </View>
                            </View>
                          </View>
                        </Pressable>
                        {productEstimate ? (
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => openBreakdown(product.code)}
                            style={styles.breakdownButton}
                          >
                            <Text style={styles.breakdownButtonText}>View price breakup</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  })}
                </View>

                {isFareSupported && estimateError ? (
                  <Text accessibilityRole="alert" style={styles.errorText}>{estimateError}</Text>
                ) : null}
                {isFareSupported && estimateLoading ? (
                  <View style={styles.fareLoading}>
                    <ActivityIndicator color={colors.black} size="small" />
                    <Text style={styles.productDetail}>Loading fare estimates…</Text>
                  </View>
                ) : null}
                </View>

                <View style={[styles.pageColumn, { width: pageViewportWidth }]}>
                  {breakdownProductCode && breakdownProduct ? (
                    <View style={styles.breakdownPage}>
                      <Pressable
                        accessibilityLabel="Back to ride choices"
                        accessibilityRole="button"
                        onPress={closeBreakdown}
                        style={styles.breakdownBack}
                      >
                        <Icon color={colors.black} icon={ArrowLeft} size={16} />
                        <Text style={styles.breakdownBackText}>Ride choices</Text>
                      </Pressable>
                      <Text style={styles.breakdownTitle}>Price breakup</Text>
                      <Text style={styles.breakdownSubtitle}>{breakdownProduct.name}</Text>
                      {breakdownEstimate ? (
                        <>
                          <Text style={styles.breakdownDistance}>
                            {breakdownEstimate.distanceKm.toFixed(2)} km used for this fare
                          </Text>
                          <View style={styles.breakdownCard}>
                            <FareRow label="Base fare" amount={breakdownEstimate.baseAmount} />
                            {breakdownDistanceItems.length > 0
                              ? breakdownDistanceItems.map((item, index) => (
                                  <FareRow
                                    key={`${item.label}-${index}`}
                                    label={`${item.label}${item.distanceKm === undefined ? '' : ` · ${item.distanceKm.toFixed(2)} km`}`}
                                    amount={item.amount}
                                  />
                                ))
                              : <FareRow label="Distance fare" amount={breakdownEstimate.distanceAmount} />}
                            {breakdownEstimate.timeAmount > 0 ? (
                              <FareRow label="Journey time" amount={breakdownEstimate.timeAmount} />
                            ) : null}
                            {breakdownEstimate.platformFeeAmount > 0 ? (
                              <FareRow label="Platform fee" amount={breakdownEstimate.platformFeeAmount} />
                            ) : null}
                            <View style={styles.breakdownDivider} />
                            <FareRow
                              emphasized
                              label="Estimated total"
                              amount={breakdownEstimate.totalAmount}
                            />
                          </View>
                        </>
                      ) : breakdownError ? (
                        <Text accessibilityRole="alert" style={styles.errorText}>{breakdownError}</Text>
                      ) : (
                        <View style={styles.breakdownLoading}>
                          <ActivityIndicator color={colors.black} size="small" />
                          <Text style={styles.productDetail}>Loading the latest fare breakup…</Text>
                        </View>
                      )}
                    </View>
                  ) : null}
                </View>
              </Animated.View>
            </View>
          </ScrollView>

          </BlurTargetView>
          <View
            pointerEvents="box-none"
            style={[styles.bookingFooter, { paddingBottom: footerBottomPadding }]}
          >
            <View style={styles.footerFirstRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/payment', params: { returnTo: 'ride-selection' } })}
                style={({ pressed }) => [styles.footerOption, pressed && styles.pressed]}
              >
                <LiquidGlassLayer blurTarget={footerBlurTarget} />
                <View pointerEvents="none" style={styles.footerOptionContent}>
                  <Icon
                    color={colors.black}
                    icon={paymentMethod === 'CASH' ? Banknote : QrCode}
                    size={17}
                  />
                  <Text style={styles.footerOptionText}>{paymentMethod === 'CASH' ? 'Cash' : 'QR'}</Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/titanium-points')}
                style={({ pressed }) => [styles.footerOption, pressed && styles.pressed]}
              >
                <LiquidGlassLayer blurTarget={footerBlurTarget} />
                <Text pointerEvents="none" style={styles.footerOptionText}>Titanium Points</Text>
              </Pressable>
            </View>
            <View style={styles.footerSecondRow}>
              <Pressable
                accessibilityLabel="Schedule ride"
                accessibilityRole="button"
                onPress={openSchedule}
                style={({ pressed }) => [styles.scheduleButton, pressed && styles.pressed]}
              >
                <LiquidGlassLayer blurTarget={footerBlurTarget} />
                <Icon color={colors.black} icon={CalendarDays} size={20} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={bookingDisabled}
                onPress={() => void handleCreateBooking()}
                style={({ pressed }) => [
                  styles.bookButton,
                  bookingDisabled && styles.bookButtonDisabled,
                  pressed && !bookingDisabled && styles.pressed,
                ]}
              >
                <LiquidGlassLayer blurTarget={footerBlurTarget} />
                <View pointerEvents="none" style={styles.bookButtonTint} />
                {bookingLoading ? (
                  <ActivityIndicator color={colors.white} size="small" />
                ) : (
                  <Text style={styles.bookButtonText}>{bookingLabel}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

function FareRow({
  label,
  amount,
  emphasized = false,
}: {
  label: string;
  amount: number;
  emphasized?: boolean;
}) {
  return (
    <View style={styles.fareRow}>
      <Text style={[styles.fareRowLabel, emphasized && styles.fareRowEmphasized]}>{label}</Text>
      <Text style={[styles.fareRowAmount, emphasized && styles.fareRowEmphasized]}>
        {money(amount)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F1F1F1',
  },
  mobileFrame: {
    width: '100%',
    flex: 1,
    alignSelf: 'center',
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  webFrame: {
    maxWidth: 480,
    overflow: 'hidden',
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  locationHeaderWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    zIndex: 2,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs,
    backgroundColor: 'transparent',
  },
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  backButton: {
    position: 'relative',
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    borderRadius: 24,
    backgroundColor: 'rgba(238,242,247,0.45)',
    overflow: 'hidden',
  },
  locationGlass: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
    height: 42,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    borderRadius: 12,
    backgroundColor: 'rgba(238,242,247,0.45)',
  },
  locationCaption: {
    color: colors.textSecondary,
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  locationValue: {
    marginTop: 2,
    minWidth: 0,
    flexShrink: 1,
    color: colors.black,
    fontSize: 9,
    fontWeight: '600',
    lineHeight: 11,
  },
  swapButton: {
    position: 'relative',
    width: 40,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    borderRadius: 21,
    backgroundColor: 'rgba(238,242,247,0.45)',
    overflow: 'hidden',
  },
  swapButtonDisabled: {
    opacity: 0.48,
  },
  mapArea: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    overflow: 'hidden',
    backgroundColor: colors.greyLight,
  },
  mapLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.greyLight,
  },
  mapStatus: {
    color: colors.textSecondary,
    textAlign: 'center',
    fontSize: 13,
  },
  sheet: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 4,
    overflow: 'hidden',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    backgroundColor: colors.white,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 8,
  },
  sheetBackground: {
    flex: 1,
    backgroundColor: colors.white,
  },
  sheetScroll: {
    flex: 1,
  },
  sheetHeader: {
    zIndex: 1,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
  },
  dragHandleArea: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#C9C9C9',
  },
  sheetContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  headingRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headingCopy: {
    flex: 1,
  },
  tripDetails: {
    gap: 2,
    paddingBottom: spacing.xs,
  },
  tripDetail: {
    color: colors.textSecondary,
    fontSize: 9,
    lineHeight: 13,
  },
  tripDetailLabel: {
    color: colors.black,
    fontWeight: '700',
  },
  title: {
    color: colors.black,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  routeSummary: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  scheduledTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radii.lg,
    backgroundColor: colors.greyLight,
  },
  scheduledTagText: {
    color: colors.black,
    fontSize: 9,
    fontWeight: '600',
  },
  pageViewport: {
    width: '100%',
    overflow: 'hidden',
  },
  pageTrack: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  pageColumn: {
    gap: spacing.sm,
  },
  productList: {
    gap: spacing.xs,
  },
  productCard: {
    minHeight: 88,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.white,
  },
  productCardMain: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  productCardSelected: {
    borderWidth: 1.5,
    borderColor: colors.black,
    backgroundColor: '#FAFAFA',
  },
  productCardUnavailable: {
    opacity: 0.58,
  },
  vehicleImageFrame: {
    width: 50,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    backgroundColor: colors.greyLight,
  },
  vehicleImage: {
    width: 48,
    height: 44,
  },
  productCopy: {
    minWidth: 0,
    flex: 1,
  },
  productName: {
    color: colors.black,
    fontSize: 12,
    fontWeight: '700',
  },
  productDetail: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 9,
    lineHeight: 12,
  },
  productPrice: {
    maxWidth: 128,
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  productPriceTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
  },
  breakdownButton: {
    minHeight: 24,
    alignSelf: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 7,
    marginTop: 3,
    borderRadius: radii.sm,
    backgroundColor: '#17365D',
  },
  breakdownButtonText: {
    color: colors.white,
    fontSize: 8,
    fontWeight: '700',
  },
  productFare: {
    color: colors.black,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '700',
  },
  pendingFare: {
    maxWidth: 88,
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '500',
  },
  selectionMark: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#C8C8C8',
    borderRadius: 10,
  },
  selectionMarkSelected: {
    borderColor: colors.black,
    backgroundColor: colors.black,
  },
  fareLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  breakdownPage: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  breakdownBack: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  breakdownBackText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  breakdownTitle: {
    color: colors.black,
    fontSize: 18,
    fontWeight: '700',
  },
  breakdownSubtitle: {
    color: colors.black,
    fontSize: 12,
    fontWeight: '600',
  },
  breakdownDistance: {
    color: colors.textSecondary,
    fontSize: 10,
  },
  breakdownCard: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.white,
  },
  fareRow: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  fareRowLabel: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 10,
  },
  fareRowAmount: {
    color: colors.black,
    fontSize: 10,
    fontWeight: '600',
  },
  fareRowEmphasized: {
    color: colors.black,
    fontSize: 12,
    fontWeight: '700',
  },
  breakdownDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.xs,
    backgroundColor: colors.border,
  },
  breakdownLoading: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  errorText: {
    color: '#A32222',
    fontSize: 11,
    lineHeight: 15,
  },
  bookingFooter: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 3,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    backgroundColor: 'transparent',
    gap: spacing.sm,
  },
  footerFirstRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  footerOption: {
    position: 'relative',
    minHeight: 42,
    flex: 1,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: 'rgba(255,255,255,0.12)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 4,
  },
  footerOptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  bookButtonTint: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.78)',
  },
  footerOptionText: {
    color: colors.black,
    fontSize: 11,
    fontWeight: '600',
  },
  footerSecondRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  scheduleButton: {
    position: 'relative',
    width: 48,
    height: 48,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.12)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 4,
  },
  bookButton: {
    position: 'relative',
    minHeight: 48,
    flex: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: 'rgba(0,0,0,0.1)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 4,
  },
  bookButtonDisabled: {
    opacity: 0.42,
  },
  bookButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
});
