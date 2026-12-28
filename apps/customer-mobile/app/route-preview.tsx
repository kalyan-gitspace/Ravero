import {
  ArrowLeft,
  ArrowLeftRight,
  Banknote,
  CalendarDays,
  Check,
  Clock3,
  QrCode,
} from 'lucide-react-native';
import { BlurTargetView } from 'expo-blur';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Image,
  Modal,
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
import { useCustomerAuth } from '../components/auth/AuthProvider';
import { useBookingSelection } from '../components/booking/BookingSelectionContext';
import { LiquidGlassLayer } from '../components/LiquidGlassLayer';
import { RouteMap } from '../components/maps/RouteMap';
import { useLocationSelection } from '../components/location/LocationSelectionContext';
import { useTitaniumBalance } from '../components/titanium/TitaniumBalanceContext';
import { TitaniumRedemptionControls } from '../components/titanium/TitaniumRedemptionControls';
import { TitaniumRedemptionToast } from '../components/titanium/TitaniumRedemptionToast';
import { customerApi } from '../src/api/client';
import type {
  BookingEstimate,
  BookingLocation,
  BookingRequest,
  MapRoute,
  SelectedLocation,
} from '../src/api/types';
import {
  areSameRideCoordinates,
  createRideBookingRequest,
  isSupportedRideCategory,
  shouldUseRentalTariff,
  SAME_LOCATION_ERROR,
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

type SheetSnapPosition = 'expanded' | 'middle' | 'collapsed';

const RIDE_GLASS = {
  blurIntensity: 20,
  surface: 'rgba(255,255,255,0.06)',
  calendarSurface: '#F7F7F7',
  shadowColor: '#000000',
  shadowOpacity: 0.42,
  shadowRadius: 24,
  shadowOffsetY: 8,
  elevation: 8,
  innerHighlightOpacity: 0.38,
  innerDarkShadowOpacity: 0.1,
  innerShadowRadius: 5,
  innerEdgeSize: 2,
  breakdownBackground: '#456B93',
  breakdownPressed: '#557A9F',
} as const;

const SHEET_DRAG = {
  minimumVisibleCategoryHeight: 72,
  velocityThreshold: 550,
  damping: 26,
  stiffness: 280,
} as const;

const SHEET_HEADER_HEIGHT_FALLBACK = 64;
const SHEET_TOP_CORNER_RADIUS = 18;

const TOP_CONTROL_SHADOW = {
  shadowColor: RIDE_GLASS.shadowColor,
  shadowOffset: { width: 0, height: 7 },
  shadowOpacity: 0.36,
  shadowRadius: 20,
  elevation: 6,
} as const;

const RIDE_BUTTON_SHADOW = {
  shadowColor: RIDE_GLASS.shadowColor,
  shadowOffset: { width: 0, height: RIDE_GLASS.shadowOffsetY },
  shadowOpacity: RIDE_GLASS.shadowOpacity,
  shadowRadius: RIDE_GLASS.shadowRadius,
  elevation: RIDE_GLASS.elevation,
} as const;

const RIDE_GLASS_SURFACE = {
  backgroundColor: RIDE_GLASS.surface,
  ...TOP_CONTROL_SHADOW,
} as const;

const NAVBAR_GLASS_SURFACE = {
  backgroundColor: RIDE_GLASS.surface,
  ...RIDE_BUTTON_SHADOW,
} as const;

function calculateCollapsedSheetTop(
  viewportHeight: number,
  footerHeight: number,
  sheetHeaderHeight: number,
  categoryCardHeight: number,
  expandedTop: number,
) {
  const visibleCategoryArea =
    Math.max(SHEET_DRAG.minimumVisibleCategoryHeight, categoryCardHeight) + spacing.sm;
  return Math.max(
    expandedTop,
    viewportHeight - footerHeight - sheetHeaderHeight - visibleCategoryArea,
  );
}

function calculateMiddleSheetTop(
  viewportHeight: number,
  topInset: number,
  bottomInset: number,
  expandedTop: number,
  collapsedTop: number,
) {
  const availableHeight = Math.max(0, viewportHeight - topInset - bottomInset);
  const initialTop = topInset + availableHeight * 0.5;
  return Math.min(collapsedTop, Math.max(expandedTop, initialTop));
}

const rideProducts: RideProduct[] = [
  {
    code: 'BIKE',
    category: 'Bike',
    name: 'Bike',
    detail: '₹28 first 2 km · ₹7–₹8.50/km after',
    image: require('../assets/category-bike.jpeg'),
  },
  {
    code: 'SCOOTY',
    category: 'Scooty',
    name: 'Scooty',
    detail: '₹32 first 2 km · ₹11/km, then ₹9/km',
    image: require('../assets/category-scooty.png'),
  },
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
    code: 'SCHEDULE',
    category: 'Schedule',
    name: 'Schedule',
    detail: 'Choose a future date and time',
    image: require('../assets/category-schedule.jpeg'),
  },
  {
    code: 'ENGAGE',
    category: 'Engage',
    name: 'Engage',
    detail: 'Fare not configured',
    image: require('../assets/category-engage.png'),
  },
  {
    code: 'RENTALS',
    category: 'Rentals',
    name: 'Rentals',
    detail: 'Choose from three AC rental Cab types',
    image: require('../assets/category-rentals.jpeg'),
  },
  {
    code: 'TRANSPORT',
    category: 'Parcel',
    name: 'Parcel',
    detail: 'Coming Soon',
    image: require('../assets/category-package.jpeg'),
  },
  // Transport remains available with code 'TRANSPORT'; its old UI entry used the transport asset.
  {
    code: 'MACHINERY',
    category: 'Machinery',
    name: 'Machinery',
    detail: 'Coming Soon',
    image: require('../assets/category-machinery.png'),
  },
  {
    code: 'OUTSTATION',
    category: 'Outstation',
    name: 'Outstation',
    detail: 'Coming Soon',
    image: require('../assets/category-outstation.png'),
  },
];

type RouteSnapshot = { key: string; route: MapRoute | null; error: string | null };
type FareSnapshot = {
  key: string;
  estimates: Partial<Record<RideServiceTypeCode, BookingEstimate>>;
  errors: Partial<Record<RideServiceTypeCode, string>>;
};
type RentalStartingFareSnapshot = {
  key: string;
  estimate: BookingEstimate | null;
  error: string | null;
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

function NativeGlassDepthOverlay({ borderRadius }: { borderRadius: number }) {
  if (Platform.OS === 'web') return null;

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.nativeGlassDepthOverlay,
        { borderRadius },
      ]}
    >
      <View style={styles.nativeGlassHighlight} />
      <View style={styles.nativeGlassInnerShadow} />
    </View>
  );
}

export function RoutePreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const initialEstimatedFooterHeight =
    Math.max(insets.bottom, spacing.sm) + spacing.sm * 2 + 42 + 48;
  const initialExpandedTop = insets.top + spacing.xs * 2 + 48;
  const initialCollapsedTop = calculateCollapsedSheetTop(
    height,
    initialEstimatedFooterHeight,
    SHEET_HEADER_HEIGHT_FALLBACK,
    SHEET_DRAG.minimumVisibleCategoryHeight,
    initialExpandedTop,
  );
  const calculatedInitialSheetTop = calculateMiddleSheetTop(
    height,
    insets.top,
    insets.bottom,
    initialExpandedTop,
    initialCollapsedTop,
  );
  const params = useLocalSearchParams<{
    category?: string;
    stops?: string;
    scheduledAt?: string;
    schedule?: string;
    rescheduleBookingId?: string;
    serviceTypeCode?: string;
  }>();
  const { pickup, drop, clearLocation, swapLocations } = useLocationSelection();
  const { customer } = useCustomerAuth();
  const {
    rentalMode,
    rentalPackageHours,
    selectedCategory,
    selectedServiceTypeCode,
    titaniumPointsByServiceType,
    paymentMethod,
    scheduledAt: sharedScheduledAt,
    setTitaniumPointsForServiceType,
    setFareRouteQuote,
    selectCategory,
    selectServiceType,
    selectRentalServiceType,
    exitRentalMode,
    setRentalPackageHours,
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
  const [rentalStartingFareSnapshot, setRentalStartingFareSnapshot] =
    useState<RentalStartingFareSnapshot | null>(null);
  const [fareRefreshCount, setFareRefreshCount] = useState(0);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [rentalConfirmationOpen, setRentalConfirmationOpen] = useState(false);
  const [rescheduleReady, setRescheduleReady] = useState(false);
  const [breakdownProductCode, setBreakdownProductCode] = useState<RideServiceTypeCode | null>(null);
  const [pointsModalOpen, setPointsModalOpen] = useState(false);
  const [pointsModalServiceType, setPointsModalServiceType] = useState<RideServiceTypeCode | null>(null);
  const [rentalSelectionOnly, setRentalSelectionOnly] = useState(
    params.category === 'Rentals',
  );
  const [availablePoints, setAvailablePoints] = useState<number | null>(null);
  const [pointsBalanceError, setPointsBalanceError] = useState<string | null>(null);
  const [redemptionToast, setRedemptionToast] = useState<{ id: number; points: number } | null>(null);
  const { balance: titaniumBalance, refreshBalance } = useTitaniumBalance();
  const appliedPoints = titaniumPointsByServiceType[selectedServiceTypeCode] ?? 0;
  const pointsModalCode = pointsModalServiceType ?? selectedServiceTypeCode;
  const pointsModalApplied = titaniumPointsByServiceType[pointsModalCode] ?? 0;
  const rescheduleBookingId = typeof params.rescheduleBookingId === 'string'
    ? params.rescheduleBookingId
    : undefined;
  const [frameHeight, setFrameHeight] = useState(0);
  const [locationHeaderHeight, setLocationHeaderHeight] = useState(0);
  const [sheetHeaderHeight, setSheetHeaderHeight] = useState(0);
  const [bookingFooterHeight, setBookingFooterHeight] = useState(0);
  const [categoryCardHeight, setCategoryCardHeight] = useState(0);
  const [sheetTop] = useState(() => new Animated.Value(calculatedInitialSheetTop));
  const [pageViewportWidth, setPageViewportWidth] = useState(0);
  const mapBlurTarget = useRef<ComponentRef<typeof View>>(null);
  const footerBlurTarget = useRef<ComponentRef<typeof View>>(null);
  const bookingInFlight = useRef(false);
  const idempotencyKey = useRef<string | null>(null);
  const routeRequestId = useRef(0);
  const fareRequestId = useRef(0);
  const fareEstimateCache = useRef(new Map<string, Promise<BookingEstimate>>());
  const sheetTopRef = useRef(calculatedInitialSheetTop);
  const sheetTouch = useRef<{
    startY: number;
    startTop: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    hasMoved: boolean;
  } | null>(null);
  const sheetPointerActive = useRef(false);
  const sheetPointerId = useRef<number | null>(null);
  const sheetSnapPosition = useRef<SheetSnapPosition>('middle');
  const hasUserDraggedSheet = useRef(false);
  const snapPoints = useRef({
    expanded: initialExpandedTop,
    middle: calculatedInitialSheetTop,
    collapsed: initialCollapsedTop,
  });
  const fareRefreshKey = useRef<string | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const scrollOffset = useRef(0);
  const breakdownScrollOffset = useRef(0);
  const [breakdownAnimation] = useState(() => new Animated.Value(0));
  const toastSequence = useRef(0);
  useEffect(() => {
    if (!rescheduleBookingId) return;
    let active = true;
    void customerApi.getBooking(rescheduleBookingId)
      .then((booking) => {
        if (!active) return;
        if (booking.status !== 'REQUESTED' || !booking.scheduledAt) {
          setBookingError('This scheduled booking can no longer be rescheduled.');
          return;
        }
        if (booking.serviceType.code !== selectedServiceTypeCode) {
          setBookingError('The selected ride category does not match this booking.');
          return;
        }
        setTitaniumPointsForServiceType(
          selectedServiceTypeCode,
          booking.titaniumPointsRedeemed,
        );
        setRescheduleReady(true);
      })
      .catch((error: unknown) => {
        if (active) {
          setBookingError(error instanceof Error ? error.message : 'Could not load this booking.');
        }
      });
    return () => {
      active = false;
    };
  }, [rescheduleBookingId, selectedServiceTypeCode, setTitaniumPointsForServiceType]);

  const pickupLatitude = pickup?.latitude;
  const pickupLongitude = pickup?.longitude;
  const dropLatitude = drop?.latitude;
  const dropLongitude = drop?.longitude;
  const routeKey = `${pickupLatitude ?? ''}:${pickupLongitude ?? ''}>${dropLatitude ?? ''}:${dropLongitude ?? ''}`;
  const hasValidLocations = hasValidCoordinates(pickup) && hasValidCoordinates(drop);
  const sameLocation = Boolean(
    hasValidLocations && pickup && drop && areSameRideCoordinates(pickup, drop),
  );
  const hasBothLocations = hasValidLocations && !sameLocation;
  const routeRequestKey = `${routeKey}:${fareRefreshCount}`;
  const selectedRoute =
    hasBothLocations && routeSnapshot?.key === routeRequestKey ? routeSnapshot.route : null;
  const rentalStartingFareKey = selectedRoute
    ? `${routeRequestKey}:${selectedRoute.fareRouteToken}:${rentalPackageHours}`
    : null;
  const rentalStartingEstimate =
    rentalStartingFareKey && rentalStartingFareSnapshot?.key === rentalStartingFareKey
      ? rentalStartingFareSnapshot.estimate
      : null;
  const rentalStartingFareError =
    rentalStartingFareKey && rentalStartingFareSnapshot?.key === rentalStartingFareKey
      ? rentalStartingFareSnapshot.error
      : null;
  const routeLoading = hasBothLocations && routeSnapshot?.key !== routeRequestKey;
  const routeError = sameLocation
    ? SAME_LOCATION_ERROR
    : !hasValidLocations
      ? 'Choose both a pickup and destination to preview a route.'
      : routeSnapshot?.key === routeRequestKey
        ? routeSnapshot.error
        : null;
  const bookingRequest = useMemo(
    () =>
      pickup && drop
        ? ({
            ...createRideBookingRequest(
            selectedServiceTypeCode,
            pickup,
            drop,
            stopResult.stops,
            scheduledAt,
            rentalMode,
            rentalPackageHours,
            ),
            ...(appliedPoints > 0 ? { titaniumPoints: appliedPoints, paymentMode: 'CASH' as const } : {}),
          } as ReturnType<typeof createRideBookingRequest>)
        : null,
    [appliedPoints, drop, pickup, rentalMode, rentalPackageHours, scheduledAt, selectedServiceTypeCode, stopResult.stops],
  );
  const redemptionKey = Object.entries(titaniumPointsByServiceType)
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([code, points]) => `${code}:${points}`)
    .join(',');
  const fareKey = selectedRoute
    ? `${routeRequestKey}:${selectedRoute.fareRouteToken}:${rentalMode ? `rental-${rentalPackageHours}` : 'standard'}:${redemptionKey}`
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
  const estimatedFooterHeight = footerBottomPadding + spacing.sm * 2 + 42 + 48;
  const footerHeight = bookingFooterHeight || estimatedFooterHeight;
  const viewportHeight = frameHeight || height;
  const collapsedSheetTop = calculateCollapsedSheetTop(
    viewportHeight,
    footerHeight,
    sheetHeaderHeight,
    categoryCardHeight,
    locationHeaderHeight,
  );
  const mapAreaHeight = useMemo(
    () =>
      Platform.OS === 'web'
        ? Animated.add(sheetTop, SHEET_TOP_CORNER_RADIUS)
        : collapsedSheetTop + SHEET_TOP_CORNER_RADIUS,
    [collapsedSheetTop, sheetTop],
  );
  const breakdownProduct = breakdownProductCode
    ? rideProducts.find((product) => product.code === breakdownProductCode) ?? null
    : null;
  const breakdownEstimate = breakdownProductCode
    ? estimates[breakdownProductCode] ?? null
    : null;
  const breakdownError = breakdownProductCode
    ? estimateErrors[breakdownProductCode] ?? null
    : null;
  const isTwoWheelerBreakdown =
    breakdownProductCode === 'BIKE' || breakdownProductCode === 'SCOOTY';
  const breakdownDistanceItems = breakdownEstimate?.distanceBreakdown?.filter(
    (item) => !item.label.toLowerCase().includes('fixed fare'),
  ) ?? [];
  const displayedProducts = rentalSelectionOnly
    ? rideProducts.filter((product) =>
        product.code === 'CAB_ECO_AC' ||
        product.code === 'CAB_PREMIUM_AC' ||
        product.code === 'CAB_XL_AC',
      )
    : rideProducts.filter(
        // Keep legacy product definitions intact but out of the active selector.
        (product) => product.code !== 'MACHINERY' && product.code !== 'OUTSTATION',
      );
  const openPointsModal = (serviceTypeCode: RideServiceTypeCode) => {
    setPointsModalServiceType(serviceTypeCode);
    setPointsBalanceError(null);
    setPointsModalOpen(true);
    void refreshBalance()
      .then(setAvailablePoints)
      .catch((error: unknown) => {
        setAvailablePoints(null);
        setPointsBalanceError(error instanceof Error ? error.message : 'Could not load Titanium Points balance.');
      });
  };
  const selectRideProduct = (serviceTypeCode: RideServiceTypeCode) => {
    if (rentalSelectionOnly) {
      selectRentalServiceType(serviceTypeCode);
      return;
    }
    selectServiceType(serviceTypeCode);
  };

  const confirmTitaniumRedemption = async (points: number) => {
    if (!pickup || !drop || !selectedRoute) {
      throw new Error('Wait for a valid route before applying Titanium Points.');
    }
    const request = createRideBookingRequest(
      pointsModalCode,
      pickup,
      drop,
      stopResult.stops,
      scheduledAt,
      rentalMode,
      rentalPackageHours,
    );
    if (!request) throw new Error('This ride category cannot use Titanium Points.');
    const estimate = await customerApi.estimateBooking({
      ...request,
      titaniumPoints: points,
      paymentMode: 'CASH',
    }, selectedRoute.fareRouteToken);
    const applied = estimate.titaniumPointsRedeemed;
    if (!Number.isSafeInteger(applied) || !applied || applied < 1) {
      throw new Error('The fare service did not apply Titanium Points to this estimate.');
    }
    setTitaniumPointsForServiceType(pointsModalCode, applied);
    setRedemptionToast({ id: ++toastSequence.current, points: applied });
    return applied;
  };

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
      hasMoved: false,
    };
  };

  const moveSheetDrag = (pageY: number) => {
    const touch = sheetTouch.current;
    if (!touch) return;
    const now = Date.now();
    if (!touch.hasMoved && Math.abs(pageY - touch.startY) < 3) {
      touch.lastY = pageY;
      touch.lastTime = now;
      return;
    }
    touch.hasMoved = true;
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
    if (!touch.hasMoved) return;
    hasUserDraggedSheet.current = true;
    const points: { position: SheetSnapPosition; top: number }[] = [
      { position: 'expanded', top: snapPoints.current.expanded },
      { position: 'middle', top: snapPoints.current.middle },
      { position: 'collapsed', top: snapPoints.current.collapsed },
    ];
    const nearestIndex = (top: number) =>
      points.reduce(
        (nearest, point, index) =>
          Math.abs(point.top - top) < Math.abs(points[nearest].top - top)
            ? index
            : nearest,
        0,
      );
    const startIndex = nearestIndex(touch.startTop);
    let targetIndex = nearestIndex(sheetTopRef.current);
    if (touch.velocity < -SHEET_DRAG.velocityThreshold) {
      targetIndex = Math.max(0, startIndex - 1);
    } else if (touch.velocity > SHEET_DRAG.velocityThreshold) {
      targetIndex = Math.min(points.length - 1, startIndex + 1);
    }
    const targetPoint = points[targetIndex];
    sheetSnapPosition.current = targetPoint.position;
    const target = targetPoint.top;
    sheetTopRef.current = target;
    Animated.spring(sheetTop, {
      toValue: target,
      useNativeDriver: false,
      damping: SHEET_DRAG.damping,
      stiffness: SHEET_DRAG.stiffness,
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
    if (
      (pointerType !== 'mouse' && pointerType !== 'pen') ||
      event.nativeEvent.button !== 0
    ) {
      return;
    }
    sheetPointerActive.current = true;
    sheetPointerId.current = event.nativeEvent.pointerId;
    event.preventDefault();
    if (
      typeof HTMLElement !== 'undefined' &&
      event.currentTarget instanceof HTMLElement
    ) {
      event.currentTarget.setPointerCapture(event.nativeEvent.pointerId);
    }
    startSheetDrag(event.nativeEvent.pageY);
  };
  const handleSheetPointerMove = (event: PointerEvent) => {
    if (
      sheetPointerActive.current &&
      sheetPointerId.current === event.nativeEvent.pointerId
    ) {
      moveSheetDrag(event.nativeEvent.pageY);
    }
  };
  const handleSheetPointerEnd = (event: PointerEvent) => {
    if (
      !sheetPointerActive.current ||
      sheetPointerId.current !== event.nativeEvent.pointerId
    ) {
      return;
    }
    sheetPointerActive.current = false;
    sheetPointerId.current = null;
    if (
      typeof HTMLElement !== 'undefined' &&
      event.currentTarget instanceof HTMLElement &&
      event.currentTarget.hasPointerCapture(event.nativeEvent.pointerId)
    ) {
      event.currentTarget.releasePointerCapture(event.nativeEvent.pointerId);
    }
    finishSheetDrag();
  };

  useEffect(() => {
    if (
      frameHeight <= 0 ||
      locationHeaderHeight <= 0 ||
      sheetHeaderHeight <= 0
    ) {
      return;
    }
    const expanded = locationHeaderHeight;
    const collapsed = calculateCollapsedSheetTop(
      frameHeight,
      footerHeight,
      sheetHeaderHeight,
      categoryCardHeight,
      expanded,
    );
    const middle = calculateMiddleSheetTop(
      frameHeight,
      insets.top,
      insets.bottom,
      expanded,
      collapsed,
    );
    snapPoints.current = { expanded, middle, collapsed };
    const target = hasUserDraggedSheet.current
      ? snapPoints.current[sheetSnapPosition.current]
      : middle;
    sheetTopRef.current = target;
    sheetTop.setValue(target);
  }, [
    categoryCardHeight,
    footerHeight,
    frameHeight,
    locationHeaderHeight,
    insets.bottom,
    insets.top,
    sheetHeaderHeight,
    sheetTop,
  ]);

  useEffect(() => {
    if (isRideCategory(params.category)) {
      selectCategory(params.category);
      queueMicrotask(() => setRentalSelectionOnly(params.category === 'Rentals'));
    }
  }, [params.category, selectCategory]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !rentalSelectionOnly) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setBreakdownProductCode(null);
      breakdownAnimation.setValue(0);
      setRentalSelectionOnly(false);
      exitRentalMode();
      return true;
    });
    return () => subscription.remove();
  }, [breakdownAnimation, exitRentalMode, rentalSelectionOnly]);

  useEffect(() => {
    const product = rideProducts.find((item) => item.code === params.serviceTypeCode);
    if (!product) return;
    if (
      params.category === 'Rentals' &&
      (
        product.code === 'CAB_ECO_AC' ||
        product.code === 'CAB_PREMIUM_AC' ||
        product.code === 'CAB_XL_AC'
      )
    ) {
      queueMicrotask(() => setRentalSelectionOnly(true));
      selectRentalServiceType(product.code);
    } else if (params.category !== 'Rentals') {
      selectServiceType(product.code);
    }
  }, [params.category, params.serviceTypeCode, selectRentalServiceType, selectServiceType]);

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
          key: routeRequestKey,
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
          key: routeRequestKey,
          route: null,
          error: error instanceof Error ? error.message : 'Could not calculate the route.',
        });
      });
    return () => {
      active = false;
    };
  }, [
    dropLatitude,
    dropLongitude,
    fareRefreshCount,
    hasBothLocations,
    pickupLatitude,
    pickupLongitude,
    routeRequestKey,
    stopResult.stops,
  ]);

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
    const supportedProducts = rentalMode
      ? rideProducts.filter((product) =>
          product.code === 'CAB_ECO_AC' ||
          product.code === 'CAB_PREMIUM_AC' ||
          product.code === 'CAB_XL_AC',
        )
      : rideProducts.filter((product) =>
          isSupportedRideCategory(product.code),
        );
    const getEstimate = async (
      product: RideProduct,
      request: BookingRequest,
    ): Promise<BookingEstimate> => {
      const requestFareType = request.rental
        ? `rental-${request.rentalPackageHours ?? 2}`
        : 'standard';
      const cacheKey = `${requestFareType}:${selectedRoute.fareRouteToken}:${product.code}:${request.titaniumPoints ?? 0}`;
      const existing = fareEstimateCache.current.get(cacheKey);
      if (existing) {
        try {
          const cachedEstimate = await existing;
          if (Date.parse(cachedEstimate.expiresAt) > Date.now()) return cachedEstimate;
        } catch {
          if (fareEstimateCache.current.get(cacheKey) === existing) {
            fareEstimateCache.current.delete(cacheKey);
          }
        }
        fareEstimateCache.current.delete(cacheKey);
      }

      const estimatePromise = customerApi.estimateBooking(request, selectedRoute.fareRouteToken);
      fareEstimateCache.current.set(cacheKey, estimatePromise);
      try {
        return await estimatePromise;
      } catch (error) {
        if (fareEstimateCache.current.get(cacheKey) === estimatePromise) {
          fareEstimateCache.current.delete(cacheKey);
        }
        throw error;
      }
    };
    const requests = supportedProducts.map(async (product) => {
      try {
        const estimateAsRental = shouldUseRentalTariff(product.code, rentalMode);
        const baseRequest = createRideBookingRequest(
          product.code,
          pickup,
          drop,
          stopResult.stops,
          undefined,
          estimateAsRental,
          estimateAsRental ? rentalPackageHours : 2,
        );
        if (!baseRequest) {
          return {
            code: product.code,
            error: 'This ride category is Coming Soon.',
          };
        }
        const points = titaniumPointsByServiceType[product.code] ?? 0;
        const request = {
          ...baseRequest,
          ...(points > 0 ? { titaniumPoints: points, paymentMode: 'CASH' as const } : {}),
        };
        return {
          code: product.code,
          estimate: await getEstimate(product, request),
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
  }, [
    drop,
    fareKey,
    hasBothLocations,
    pickup,
    rentalMode,
    rentalPackageHours,
    selectedRoute,
    stopResult.stops,
    titaniumPointsByServiceType,
  ]);

  useEffect(() => {
    if (rentalSelectionOnly) return;
    if (!selectedRoute || !rentalStartingFareKey || !pickup || !drop) return;
    const request = createRideBookingRequest(
      'CAB_ECO_AC',
      pickup,
      drop,
      [],
      undefined,
      true,
      rentalPackageHours,
    );
    if (!request) return;

    let active = true;
    void customerApi
      .estimateBooking(request, selectedRoute.fareRouteToken)
      .then((estimate) => {
        if (active) {
          setRentalStartingFareSnapshot({
            key: rentalStartingFareKey,
            estimate,
            error: null,
          });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setRentalStartingFareSnapshot({
            key: rentalStartingFareKey,
            estimate: null,
            error: error instanceof Error ? error.message : 'Could not load the rental starting fare.',
          });
        }
      });

    return () => {
      active = false;
    };
  }, [
    drop,
    pickup,
    rentalStartingFareKey,
    rentalSelectionOnly,
    rentalPackageHours,
    selectedRoute,
  ]);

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
    if (rentalSelectionOnly) {
      setBreakdownProductCode(null);
      breakdownAnimation.setValue(0);
      setRentalSelectionOnly(false);
      exitRentalMode();
      return;
    }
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
        locationContext: 'edit_existing_locations',
        ...(typeof params.stops === 'string' ? { stops: params.stops } : {}),
        ...(scheduledAt ? { scheduledAt } : {}),
        ...(rescheduleBookingId ? { rescheduleBookingId } : {}),
        ...(rescheduleBookingId ? { serviceTypeCode: selectedServiceTypeCode } : {}),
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
    if (pickup && drop && areSameRideCoordinates(pickup, drop)) return;
    if (
      !hasBothLocations ||
      (rentalSelectionOnly && (!rentalMode || !selectedServiceTypeCode.startsWith('CAB_'))) ||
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
      (Boolean(rescheduleBookingId) && !rescheduleReady) ||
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
      if (rescheduleBookingId) {
        await customerApi.rescheduleBooking(
          rescheduleBookingId,
          bookingRequest,
          selectedRoute.fareRouteToken,
        );
        void refreshBalance().catch((balanceError: unknown) => {
          console.error('Reschedule succeeded, but Titanium Points could not be refreshed.', balanceError);
        });
        router.replace({
          pathname: '/(tabs)/bookings',
          params: { bookingNotice: 'rescheduled' },
        });
      } else {
        await customerApi.createBooking(
          bookingRequest,
          selectedRoute.fareRouteToken,
          idempotencyKey.current,
        );
        void refreshBalance().catch((balanceError: unknown) => {
          console.error('Booking succeeded, but Titanium Points could not be refreshed.', balanceError);
        });
        router.push('/(tabs)/bookings');
      }
      idempotencyKey.current = null;
    } catch (error) {
      setBookingError(error instanceof Error ? error.message : 'Could not book this ride.');
    } finally {
      bookingInFlight.current = false;
      setBookingLoading(false);
    }
  };

  const openSchedule = () => {
    setFareRouteQuote(
      selectedRoute && estimate && pickup && drop
        ? {
            token: selectedRoute.fareRouteToken,
            expiresAt: estimate.expiresAt,
            customerId: customer?.id ?? null,
            pickup: { latitude: pickup.latitude, longitude: pickup.longitude },
            dropoff: { latitude: drop.latitude, longitude: drop.longitude },
          }
        : null,
    );
    router.push({
      pathname: '/schedule',
      params: {
        returnTo: 'ride-selection',
        ...(drop ? { destination: drop.label } : {}),
        ...(typeof params.stops === 'string' ? { stops: params.stops } : {}),
        ...(scheduledAt ? { scheduledAt } : {}),
        ...(rescheduleBookingId ? { rescheduleBookingId } : {}),
        ...(rescheduleBookingId ? { serviceTypeCode: selectedServiceTypeCode } : {}),
      },
    });
  };

  const bookingDisabled = Boolean(
    !hasBothLocations ||
      (rentalSelectionOnly && (!rentalMode || !selectedServiceTypeCode.startsWith('CAB_'))) ||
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
      bookingLoading ||
      (Boolean(rescheduleBookingId) && !rescheduleReady),
  );
  const bookingLabel = rescheduleBookingId
    ? 'Confirm reschedule'
    : selectedProduct?.code === 'AUTO'
    ? 'Book Auto'
    : rentalMode
      ? `Book ${selectedProduct?.name ?? 'rental cab'}`
    : selectedProduct?.category === 'Cab'
      ? ({
          CAB_ECO_NON_AC: 'Book Eco Non AC cab',
          CAB_ECO_AC: 'Book Eco AC cab',
          CAB_PREMIUM_NON_AC: 'Book Premium Non AC cab',
          CAB_PREMIUM_AC: 'Book Premium AC cab',
          CAB_XL_NON_AC: 'Book XL Non AC cab',
          CAB_XL_AC: 'Book XL AC cab',
        } as const)[selectedProduct.code as keyof {
          CAB_ECO_NON_AC: 'Book Eco Non AC cab';
          CAB_ECO_AC: 'Book Eco AC cab';
          CAB_PREMIUM_NON_AC: 'Book Premium Non AC cab';
          CAB_PREMIUM_AC: 'Book Premium AC cab';
          CAB_XL_NON_AC: 'Book XL Non AC cab';
          CAB_XL_AC: 'Book XL AC cab';
        }]
      : `Book ${selectedProduct?.category ?? selectedCategory}`;

  return (
    <View style={styles.screen}>
      <Modal
        transparent
        visible={pointsModalOpen}
        animationType="fade"
        onRequestClose={() => setPointsModalOpen(false)}
      >
        <View style={styles.pointsModalBackdrop}>
          <View style={styles.pointsModalCard}>
            <TitaniumRedemptionControls
              availablePoints={availablePoints}
              balanceError={pointsBalanceError}
              appliedPoints={pointsModalApplied}
              variant="dialog"
              onCancel={() => setPointsModalOpen(false)}
              onConfirm={confirmTitaniumRedemption}
              onRemove={() => {
                setTitaniumPointsForServiceType(pointsModalCode, 0);
                setRedemptionToast(null);
              }}
            />
          </View>
          {redemptionToast ? (
            <TitaniumRedemptionToast
              key={redemptionToast.id}
              points={redemptionToast.points}
              top={insets.top + spacing.sm}
              onDismiss={() =>
                setRedemptionToast((current) =>
                  current?.id === redemptionToast.id ? null : current,
                )
              }
            />
          ) : null}
        </View>
      </Modal>
      <View
        onLayout={(event) => {
          const nextHeight = event.nativeEvent.layout.height;
          setFrameHeight((current) => current === nextHeight ? current : nextHeight);
        }}
        style={[styles.mobileFrame, Platform.OS === 'web' && styles.webFrame]}
      >
        <View
          onLayout={(event) => {
            const nextHeight = event.nativeEvent.layout.height;
            setLocationHeaderHeight((current) =>
              current === nextHeight ? current : nextHeight,
            );
          }}
          style={[styles.locationHeaderWrap, { paddingTop: insets.top + spacing.xs }]}
        >
          <View style={styles.locationHeader}>
            <Pressable
              accessibilityLabel={rentalSelectionOnly ? 'Back to ride choices' : 'Back to Home and clear locations'}
              accessibilityRole="button"
              nativeID="ride-back-control"
              onPress={handleBackToHome}
              style={styles.backButton}
            >
              <LiquidGlassLayer
                blurTarget={mapBlurTarget}
                borderRadius={24}
                intensity={RIDE_GLASS.blurIntensity}
                nativeID="ride-back-glass"
              />
              <View pointerEvents="none" style={styles.glassForeground}>
                <Icon color={colors.black} icon={ArrowLeft} size={19} />
              </View>
            </Pressable>
            <Pressable
              accessibilityLabel={`Edit pickup: ${locationValue(pickup)}`}
              accessibilityRole="button"
              nativeID="ride-pickup-control"
              onPress={() => openLocationPicker('pickup')}
              style={styles.locationGlass}
            >
              <LiquidGlassLayer
                blurTarget={mapBlurTarget}
                borderRadius={12}
                intensity={RIDE_GLASS.blurIntensity}
                nativeID="ride-pickup-glass"
              />
              <View pointerEvents="none" style={styles.glassForeground}>
                <Text style={styles.locationCaption}>PICKUP</Text>
                <Text ellipsizeMode="tail" numberOfLines={1} style={styles.locationValue}>
                  {locationValue(pickup)}
                </Text>
              </View>
            </Pressable>
            <Pressable
              accessibilityLabel={`Edit destination: ${locationValue(drop)}`}
              accessibilityRole="button"
              nativeID="ride-destination-control"
              onPress={() => openLocationPicker('drop')}
              style={styles.locationGlass}
            >
              <LiquidGlassLayer
                blurTarget={mapBlurTarget}
                borderRadius={12}
                intensity={RIDE_GLASS.blurIntensity}
                nativeID="ride-destination-glass"
              />
              <View pointerEvents="none" style={styles.glassForeground}>
                <Text style={styles.locationCaption}>DESTINATION</Text>
                <Text ellipsizeMode="tail" numberOfLines={1} style={styles.locationValue}>
                  {locationValue(drop)}
                </Text>
              </View>
            </Pressable>
            <Pressable
              accessibilityLabel="Swap pickup and destination"
              accessibilityRole="button"
              accessibilityState={{ disabled: !pickup && !drop }}
              disabled={!pickup && !drop}
              nativeID="ride-swap-control"
              onPress={() => {
                idempotencyKey.current = null;
                setBookingError(null);
                swapLocations();
              }}
              style={[
                styles.swapButton,
                !pickup && !drop && styles.swapButtonDisabled,
              ]}
            >
              <LiquidGlassLayer
                blurTarget={mapBlurTarget}
                borderRadius={21}
                intensity={RIDE_GLASS.blurIntensity}
                nativeID="ride-swap-glass"
              />
              <View pointerEvents="none" style={styles.glassForeground}>
                <Icon color={colors.black} icon={ArrowLeftRight} size={16} />
              </View>
            </Pressable>
          </View>
        </View>

        <Animated.View
          style={[
            styles.mapArea,
            { height: mapAreaHeight },
          ]}
        >
          <BlurTargetView ref={mapBlurTarget} style={StyleSheet.absoluteFill}>
            {hasBothLocations && selectedRoute && pickup && drop ? (
              <RouteMap
                destination={drop}
                destinationLabel={drop.label}
                origin={pickup}
                originLabel={pickup.label}
                route={selectedRoute}
                locationButtonBottomOffset={SHEET_TOP_CORNER_RADIUS}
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
          </BlurTargetView>
        </Animated.View>

        <Animated.View style={[styles.sheet, { top: sheetTop }]}>
          <BlurTargetView ref={footerBlurTarget} style={styles.sheetBackground}>
            <View
              onLayout={(event) => {
                const nextHeight = event.nativeEvent.layout.height;
                setSheetHeaderHeight((current) =>
                  current === nextHeight ? current : nextHeight,
                );
              }}
              style={styles.sheetHeader}
            >
              <View
                onPointerCancel={handleSheetPointerEnd}
                onPointerDown={handleSheetPointerDown}
                onLostPointerCapture={handleSheetPointerEnd}
                onPointerMove={handleSheetPointerMove}
                onPointerUp={handleSheetPointerEnd}
                onTouchCancel={handleSheetTouchEnd}
                onTouchEnd={handleSheetTouchEnd}
                onTouchMove={handleSheetTouchMove}
                onTouchStart={handleSheetTouchStart}
                style={styles.dragHandleArea}
              >
                <View style={styles.dragHandle} />
              </View>
              {breakdownProductCode ? null : (
                <View style={styles.headingRow}>
                  {rentalSelectionOnly ? (
                    <Pressable
                      accessibilityLabel="Back to ride choices"
                      accessibilityRole="button"
                      onPress={handleBackToHome}
                      style={styles.rentalHeadingBackButton}
                    >
                      <Icon color={colors.black} icon={ArrowLeft} size={19} />
                    </Pressable>
                  ) : null}
                  <View style={styles.headingCopy}>
                    <Text style={styles.title}>
                      {rentalSelectionOnly ? 'Select a rental cab' : 'Choose your ride'}
                    </Text>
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
              )}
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
              <>
                <Text accessibilityRole="alert" style={styles.errorText}>{routeError}</Text>
                {hasBothLocations && !routeLoading ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setFareRefreshCount((count) => count + 1)}
                    style={styles.retryFareButton}
                  >
                    <Text style={styles.retryFareText}>Retry route</Text>
                  </Pressable>
                ) : null}
              </>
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
                  {rentalSelectionOnly && rentalMode ? (
                    <View style={styles.rentalTripTypeCard}>
                      <Text style={styles.rentalTripTypeTitle}>Select rental package</Text>
                      <View style={styles.rentalTripTypeOptions}>
                        {Array.from({ length: 12 }, (_, index) => index + 1).map((hours) => (
                          <Pressable
                            accessibilityRole="radio"
                            accessibilityState={{ selected: rentalPackageHours === hours }}
                            key={hours}
                            onPress={() => setRentalPackageHours(hours)}
                            style={[
                              styles.rentalTripTypeOption,
                              rentalPackageHours === hours && styles.rentalTripTypeOptionSelected,
                            ]}
                          >
                            <Text
                              style={[
                                styles.rentalTripTypeOptionText,
                                rentalPackageHours === hours && styles.rentalTripTypeOptionTextSelected,
                              ]}
                            >
                              {hours} hr
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                      <Text style={styles.rentalTripTypeOptionText}>
                        {rentalPackageHours} Hours · {rentalPackageHours * 10} km included
                      </Text>
                    </View>
                  ) : null}
                  {displayedProducts.map((product, index) => {
                    const isSelected = selectedServiceTypeCode === product.code;
                    const isScheduleAction = product.code === 'SCHEDULE';
                    const isRentalAction = product.code === 'RENTALS';
                    const isUnpricedService =
                      product.code === 'ENGAGE';
                    const supported =
                      isSupportedRideCategory(product.code) ||
                      isScheduleAction ||
                      isRentalAction;
                    const selectable = supported || isUnpricedService;
                    const productEstimate = estimates[product.code];
                    const productError = isRentalAction
                      ? rentalStartingFareError
                      : estimateErrors[product.code];
                    const productFare = isUnpricedService
                      ? 'Fare not configured'
                      : isRentalAction
                      ? !hasBothLocations
                        ? 'Select pickup and drop-off'
                        : rentalStartingEstimate
                          ? `Starts from ${money(rentalStartingEstimate.totalAmount)}`
                          : productError
                            ? productError
                            : 'Calculating…'
                      : isScheduleAction
                      ? 'Choose date & time'
                      : !hasBothLocations
                      ? 'Please select pickup/drop location'
                      : productEstimate
                        ? money(productEstimate.totalAmount)
                        : supported
                        ? productError
                          ? productError
                          : 'Calculating…'
                        : 'Coming Soon';
                    return (
                      <View
                        key={product.code}
                        onLayout={
                          index === 0
                            ? (event) => {
                                const nextHeight = event.nativeEvent.layout.height;
                                setCategoryCardHeight((current) =>
                                  current === nextHeight ? current : nextHeight,
                                );
                              }
                            : undefined
                        }
                        style={[
                          styles.productCard,
                          isSelected && styles.productCardSelected,
                          !selectable && styles.productCardUnavailable,
                        ]}
                      >
                        <Pressable
                          accessibilityLabel={`${product.name}, ${productFare}`}
                          accessibilityRole="radio"
                          accessibilityState={{ disabled: !selectable, selected: isSelected }}
                          disabled={!selectable}
                          onPress={() => {
                            if (isRentalAction) {
                              selectCategory('Rentals');
                              setRentalSelectionOnly(true);
                              return;
                            }
                            if (isScheduleAction) {
                              openSchedule();
                              return;
                            }
                            selectRideProduct(product.code);
                            idempotencyKey.current = null;
                            setBookingError(null);
                          }}
                          style={styles.productCardMain}
                        >
                          <View style={styles.vehicleImageFrame}>
                            <Image
                              source={product.image}
                              resizeMode="contain"
                              style={[
                                styles.vehicleImage,
                                {
                                  transform: [
                                    {
                                      scale: ({
                                        BIKE: 1.30,
                                        SCOOTY: 1.30,    
                                        AUTO: 1.20,
                                        CAB_ECO_NON_AC: 1.10,
                                        CAB_ECO_AC: 1.10,
                                        CAB_PREMIUM_NON_AC: 1.10,
                                        CAB_PREMIUM_AC: 1.10,
                                        CAB_XL_NON_AC: 1.10,
                                        CAB_XL_AC: 1.10,
                                        RENTALS: 1.60,
                                        SCHEDULE: 1.60,
                                        TRANSPORT: 1.40,
                                        MACHINERY: 1.60,
                                        OUTSTATION: 1.60,
                                      } as Record<string, number>)[product.code] ?? 1,
                                    },
                                  ],
                                },
                              ]}
                            />
                          </View>
                          <View style={styles.productCopy}>
                            <Text style={styles.productName}>{product.name}</Text>
                            <Text style={styles.productDetail}>
                              {rentalSelectionOnly && productEstimate?.rental
                                ? `₹${productEstimate.rentalPackageFare?.toFixed(2)} · ${productEstimate.rentalPackageHours ?? rentalPackageHours} hr · ${productEstimate.rentalIncludedKm ?? ((productEstimate.rentalPackageHours ?? rentalPackageHours) * 10)} km included${(productEstimate.titaniumDiscountAmount ?? 0) > 0 ? ` · Ti Points −${money(productEstimate.titaniumDiscountAmount ?? 0)}` : ''}`
                                : isUnpricedService ? product.detail : supported ? product.detail : 'Coming Soon'}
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
                            {productEstimate || (rentalSelectionOnly && supported) ? (
                              <View style={styles.productActionRow}>
                                {productEstimate ? (
                                  <Pressable
                                    accessibilityRole="button"
                                    nativeID="ride-breakdown-button"
                                    onPress={() => openBreakdown(product.code)}
                                    style={({ pressed }) => [
                                      styles.breakdownButton,
                                      pressed && styles.breakdownPressed,
                                    ]}
                                  >
                                    <Text style={styles.breakdownButtonText}>View price breakup</Text>
                                  </Pressable>
                                ) : null}
                                {isSupportedRideCategory(product.code) && !rescheduleBookingId ? (
                                  <Pressable
                                    accessibilityRole="button"
                                    nativeID={`ride-use-ti-points-${product.code.toLowerCase()}`}
                                    onPress={() => {
                                      selectRideProduct(product.code);
                                      openPointsModal(product.code);
                                    }}
                                    style={styles.pointsButton}
                                  >
                                    <Text style={styles.pointsButtonText}>Use Ti Points</Text>
                                  </Pressable>
                                ) : null}
                              </View>
                            ) : null}
                          </View>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>

                {isFareSupported && estimateError ? (
                  <>
                    <Text accessibilityRole="alert" style={styles.errorText}>{estimateError}</Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setFareRefreshCount((count) => count + 1)}
                      style={styles.retryFareButton}
                    >
                      <Text style={styles.retryFareText}>Retry fare estimate</Text>
                    </Pressable>
                  </>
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
                        breakdownEstimate.rental ? (
                          <>
                            <Text style={styles.breakdownDistance}>
                              {breakdownEstimate.rentalPackageHours ?? rentalPackageHours} Hours · {breakdownEstimate.rentalIncludedKm ?? (rentalPackageHours * 10)} km included
                            </Text>
                            <View style={styles.breakdownCard}>
                              <FareRow
                                label="Package fare"
                                amount={breakdownEstimate.rentalPackageFare ?? 0}
                              />
                              {(breakdownEstimate.extraDistanceKm ?? 0) > 0 ? (
                                <FareRow
                                  label={`Extra distance · ${(breakdownEstimate.extraDistanceKm ?? 0).toFixed(2)} km at ₹${breakdownEstimate.rentalRatePerKm?.toFixed(2) ?? '—'}/km`}
                                  amount={breakdownEstimate.extraDistanceAmount ?? 0}
                                />
                              ) : null}
                              {(breakdownEstimate.extraTimeMinutes ?? 0) > 0 ? (
                                <FareRow
                                  label={`Extra time · ${breakdownEstimate.extraTimeMinutes} min at ₹${breakdownEstimate.waitingRatePerMinute?.toFixed(2) ?? '—'}/min`}
                                  amount={breakdownEstimate.extraTimeAmount ?? 0}
                                />
                              ) : null}
                              <FareRow
                                label="Platform fee"
                                amount={breakdownEstimate.platformFeeAmount}
                              />
                              {(breakdownEstimate.titaniumDiscountAmount ?? 0) > 0 ? (
                                <FareRow
                                  label={`${breakdownEstimate.titaniumPointsRedeemed ?? 0} Titanium Points discount`}
                                  amount={-(breakdownEstimate.titaniumDiscountAmount ?? 0)}
                                />
                              ) : null}
                              <View style={styles.breakdownDivider} />
                              <FareRow
                                emphasized
                                label="Final estimated payable amount"
                                amount={breakdownEstimate.totalAmount}
                              />
                            </View>
                          </>
                        ) : (
                          <>
                            <Text style={styles.breakdownDistance}>
                              Fare for {breakdownEstimate.distanceKm.toFixed(2)} km ride
                            </Text>
                            <View style={styles.breakdownCard}>
                              <FareRow
                                label={breakdownProduct.code === 'AUTO'
                                  ? 'Fixed base fare for 1.6km'
                                  : isTwoWheelerBreakdown
                                    ? 'Fixed base fare for 2 km'
                                    : 'Fixed base fare for 3km'}
                                amount={breakdownEstimate.baseAmount}
                              />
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
                              <FareRow
                                label="Platform fee"
                                amount={breakdownEstimate.platformFeeAmount}
                              />
                              {titaniumPointsByServiceType[breakdownProduct.code] ? (
                                <FareRow
                                  label={`${titaniumPointsByServiceType[breakdownProduct.code]} - Titanium points discount`}
                                  amount={-(breakdownEstimate?.titaniumDiscountAmount ??
                                    (titaniumPointsByServiceType[breakdownProduct.code] ?? 0) * 0.5)}
                                />
                              ) : null}
                              <View style={styles.breakdownDivider} />
                              <FareRow
                                emphasized
                                label="Estimated total"
                                amount={breakdownEstimate.totalAmount}
                              />
                            </View>
                          </>
                        )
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
            onLayout={(event) => {
              const nextHeight = event.nativeEvent.layout.height;
              setBookingFooterHeight((current) =>
                current === nextHeight ? current : nextHeight,
              );
            }}
            style={[styles.bookingFooter, { paddingBottom: footerBottomPadding }]}
          >
            <View style={styles.footerFirstRow}>
              <Pressable
                accessibilityRole="button"
                nativeID="ride-cash-control"
                onPress={() => router.push({ pathname: '/payment', params: { returnTo: 'ride-selection' } })}
                style={styles.footerOption}
              >
                <LiquidGlassLayer
                  blurTarget={footerBlurTarget}
                  borderRadius={radii.md}
                  intensity={RIDE_GLASS.blurIntensity}
                  nativeID="ride-cash-glass"
                />
                <NativeGlassDepthOverlay borderRadius={radii.md} />
                <View
                  pointerEvents="none"
                  style={[styles.footerOptionContent, styles.glassForeground]}
                >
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
                nativeID="ride-points-control"
                onPress={() => {
                  setFareRouteQuote(
                    selectedRoute && estimate && pickup && drop
                      ? {
                          token: selectedRoute.fareRouteToken,
                          expiresAt: estimate.expiresAt,
                          customerId: customer?.id ?? null,
                          pickup: { latitude: pickup.latitude, longitude: pickup.longitude },
                          dropoff: { latitude: drop.latitude, longitude: drop.longitude },
                        }
                      : null,
                  );
                  router.push('/titanium-points');
                }}
                style={styles.footerOption}
              >
                <LiquidGlassLayer
                  blurTarget={footerBlurTarget}
                  borderRadius={radii.md}
                  intensity={RIDE_GLASS.blurIntensity}
                  nativeID="ride-points-glass"
                />
                <NativeGlassDepthOverlay borderRadius={radii.md} />
                <View pointerEvents="none" style={styles.glassForeground}>
                  <Text style={styles.footerOptionText}>
                    Titanium Points · {titaniumBalance === null ? '—' : titaniumBalance}
                  </Text>
                </View>
              </Pressable>
            </View>
            <View style={styles.footerSecondRow}>
              <Pressable
                accessibilityLabel="Schedule ride"
                accessibilityRole="button"
                nativeID="ride-calendar-control"
                onPress={openSchedule}
                style={styles.scheduleButton}
              >
                <View pointerEvents="none" style={styles.glassForeground}>
                  <Icon color={colors.black} icon={CalendarDays} size={20} />
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={bookingDisabled}
                nativeID={
                  bookingDisabled
                    ? 'ride-book-control-disabled'
                    : 'ride-book-control'
                }
                onPress={() => {
                  if (rentalMode) {
                    setRentalConfirmationOpen(true);
                  } else {
                    void handleCreateBooking();
                  }
                }}
                style={[
                  styles.bookButton,
                  bookingDisabled && styles.bookButtonDisabled,
                ]}
              >
                <View pointerEvents="none" style={styles.glassForeground}>
                  {bookingLoading ? (
                    <ActivityIndicator color={colors.white} size="small" />
                  ) : (
                    <Text style={styles.bookButtonText}>{bookingLabel}</Text>
                  )}
                </View>
              </Pressable>
            </View>
          </View>
        </Animated.View>
        {rentalConfirmationOpen ? (
          <View style={styles.rentalConfirmationViewport}>
            <View style={styles.rentalConfirmationCard}>
              <View style={[styles.rentalConfirmationHeader, { paddingTop: insets.top + spacing.sm }]}>
                <Pressable accessibilityRole="button" accessibilityLabel="Close rental confirmation" onPress={() => setRentalConfirmationOpen(false)} style={styles.rentalHeadingBackButton}>
                  <Icon color={colors.black} icon={ArrowLeft} size={17} />
                </Pressable>
                <View style={styles.rentalConfirmationHeadingCopy}>
                  <Text style={styles.rentalConfirmationTitle}>Rental Booking Confirmation</Text>
                  <Text style={styles.rentalConfirmationSubtitle}>{selectedProduct?.name ?? 'RAVERO Rental'}</Text>
                </View>
              </View>
              <ScrollView style={styles.rentalConfirmationScroll} showsVerticalScrollIndicator={false} contentContainerStyle={styles.rentalConfirmationContent}>
                <View style={styles.rentalConfirmationSection}>
                  <Text style={styles.rentalConfirmationSectionTitle}>Selected rental details</Text>
                  <View style={styles.rentalConfirmationRow}><Text style={styles.rentalConfirmationLabel}>Vehicle category</Text><Text style={styles.rentalConfirmationValue}>{selectedProduct?.name}</Text></View>
                  <View style={styles.rentalConfirmationRow}><Text style={styles.rentalConfirmationLabel}>Selected package</Text><Text style={styles.rentalConfirmationValue}>{rentalPackageHours} Hours</Text></View>
                  <View style={styles.rentalConfirmationRow}><Text style={styles.rentalConfirmationLabel}>Included distance</Text><Text style={styles.rentalConfirmationValue}>{rentalPackageHours * 10} km</Text></View>
                  <View style={styles.rentalConfirmationRow}><Text style={styles.rentalConfirmationLabel}>Package fare</Text><Text style={styles.rentalConfirmationValue}>{money(estimate?.rentalPackageFare ?? 0)}</Text></View>
                </View>
                <View style={styles.rentalConfirmationSection}>
                  <Text style={styles.rentalConfirmationSectionTitle}>Start and end time</Text>
                  <Text style={styles.rentalConfirmationBody}>Rental start time begins only when the driver actually starts the trip. The scheduled package end time is the actual driver start time plus {rentalPackageHours} hours. Actual completion time is recorded when the driver finishes the trip.</Text>
                  <Text style={styles.rentalConfirmationValue}>Waiting for driver to start trip</Text>
                </View>
                <View style={styles.rentalConfirmationSection}>
                  <Text style={styles.rentalConfirmationSectionTitle}>Included in your package</Text>
                  <Text style={styles.rentalConfirmationBody}>• {rentalPackageHours} hours of rental duration</Text>
                  <Text style={styles.rentalConfirmationBody}>• 10 km per package hour · {rentalPackageHours * 10} km included</Text>
                  <Text style={styles.rentalConfirmationBody}>• Unlimited stops</Text>
                  <Text style={styles.rentalConfirmationBody}>• Waiting at stops within the selected package duration</Text>
                </View>
                <View style={styles.rentalConfirmationSection}>
                  <Text style={styles.rentalConfirmationSectionTitle}>Additional charges</Text>
                  {selectedServiceTypeCode === 'CAB_ECO_AC'
                    ? <Text style={styles.rentalConfirmationBody}>Eco AC · ₹4/min extra time · ₹14/km extra distance</Text>
                    : selectedServiceTypeCode === 'CAB_PREMIUM_AC'
                      ? <Text style={styles.rentalConfirmationBody}>Premium AC · ₹5/min extra time · ₹15/km extra distance</Text>
                      : <Text style={styles.rentalConfirmationBody}>XL AC · ₹5.50/min extra time · ₹18/km extra distance</Text>}
                </View>
                <View style={styles.rentalConfirmationSection}>
                  <Text style={styles.rentalConfirmationSectionTitle}>When will additional charges be calculated?</Text>
                  <Text style={styles.rentalConfirmationBody}>Your additional waiting/time charges and extra-distance charges will be calculated after your entire trip is completed. If your total trip duration exceeds your selected package duration or your total travelled distance exceeds the included kilometres, the applicable additional charges will be added to your final fare.</Text>
                  <Text style={styles.rentalConfirmationBody}>Extra time is charged only if the actual trip duration exceeds the selected package duration.</Text>
                  <Text style={styles.rentalConfirmationBody}>Extra distance is charged only if the total travelled distance exceeds the package&apos;s included kilometres.</Text>
                  <Text style={styles.rentalConfirmationBody}>If both limits are exceeded, both charges apply independently.</Text>
                  <Text style={styles.rentalConfirmationBody}>Waiting at stops counts towards the selected package duration and does not attract a separate additional waiting fee.</Text>
                </View>
                <View style={styles.rentalConfirmationSection}>
                  <Text style={styles.rentalConfirmationSectionTitle}>Tolls, Parking &amp; Other Charges</Text>
                  <Text style={styles.rentalConfirmationBody}>Toll charges, parking fees and other applicable route or government charges are payable by the customer separately, as applicable.</Text>
                </View>
                <View style={styles.rentalConfirmationSection}>
                  <Text style={styles.rentalConfirmationSectionTitle}>Important – Package Duration &amp; Refund Policy</Text>
                  <Text style={styles.rentalConfirmationBody}>Your selected rental package is charged in full once the trip starts. Even if your trip is completed earlier than the selected package duration or you use fewer kilometres than the included distance, the full package fare remains payable. Unused time and unused kilometres are non-refundable.</Text>
                  <Text style={styles.rentalConfirmationBody}>Early completion does not reduce the package fare. Applicable extra-time and extra-distance charges are calculated after trip completion. Tolls, parking and other applicable charges are payable separately.</Text>
                </View>
              </ScrollView>
              <View style={[styles.rentalConfirmationFooter, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
                <Pressable accessibilityRole="button" disabled={bookingLoading || bookingDisabled} onPress={() => { setRentalConfirmationOpen(false); void handleCreateBooking(); }} style={[styles.rentalConfirmationButton, (bookingLoading || bookingDisabled) && styles.rentalConfirmationButtonDisabled]}>
                  {bookingLoading ? <ActivityIndicator color={colors.white} size="small" /> : <Text style={styles.rentalConfirmationButtonText}>Confirm &amp; Book</Text>}
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export default RoutePreviewScreen;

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
    position: 'relative',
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
    ...RIDE_GLASS_SURFACE,
    borderRadius: 24,
    overflow: 'hidden',
  },
  glassForeground: {
    position: 'relative',
    zIndex: 2,
  },
  nativeGlassDepthOverlay: {
    zIndex: 1,
    overflow: 'hidden',
  },
  nativeGlassHighlight: {
    position: 'absolute',
    top: 1,
    right: 7,
    left: 7,
    height: RIDE_GLASS.innerEdgeSize,
    borderRadius: RIDE_GLASS.innerShadowRadius,
    backgroundColor: `rgba(255,255,255,${RIDE_GLASS.innerHighlightOpacity})`,
  },
  nativeGlassInnerShadow: {
    position: 'absolute',
    right: 7,
    bottom: 1,
    left: 7,
    height: RIDE_GLASS.innerEdgeSize,
    borderRadius: RIDE_GLASS.innerShadowRadius,
    backgroundColor: `rgba(0,0,0,${RIDE_GLASS.innerDarkShadowOpacity})`,
    shadowColor: RIDE_GLASS.shadowColor,
    shadowOffset: { width: 0, height: -1 },
    shadowOpacity: RIDE_GLASS.innerDarkShadowOpacity,
    shadowRadius: RIDE_GLASS.innerShadowRadius,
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
    ...RIDE_GLASS_SURFACE,
    borderRadius: 12,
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
    ...RIDE_GLASS_SURFACE,
    borderRadius: 21,
    overflow: 'hidden',
  },
  swapButtonDisabled: {
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  mapArea: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    zIndex: 0,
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
    borderTopLeftRadius: SHEET_TOP_CORNER_RADIUS,
    borderTopRightRadius: SHEET_TOP_CORNER_RADIUS,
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
  rentalHeadingBackButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: '#F1F1F1',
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
  rentalTripTypeCard: {
    padding: spacing.sm,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.white,
  },
  rentalTripTypeTitle: { color: colors.black, fontSize: 13, fontWeight: '700' },
  rentalTripTypeOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  rentalTripTypeOption: {
    flexBasis: '30%',
    alignItems: 'center',
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
  },
  rentalTripTypeOptionSelected: { backgroundColor: colors.black, borderColor: colors.black },
  rentalTripTypeOptionText: { color: colors.black, fontSize: 12, fontWeight: '700' },
  rentalTripTypeOptionTextSelected: { color: colors.white },
  productCard: {
    minHeight: 62,
    paddingHorizontal: spacing.sm,
    paddingTop: 4,
    paddingBottom: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.white,
  },
  productCardMain: {
    minHeight: 50,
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
    height: 50,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E5E5',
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
    width: 128,
    maxWidth: '42%',
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  productPriceTop: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
  },
  breakdownButton: {
    minHeight: 21,
    alignSelf: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 6,
    marginTop: 2,
    borderRadius: radii.sm,
    backgroundColor: RIDE_GLASS.breakdownBackground,
  },
  breakdownPressed: {
    backgroundColor: RIDE_GLASS.breakdownPressed,
  },
  breakdownButtonText: {
    color: colors.white,
    fontSize: 8,
    fontWeight: '600',
  },
  productActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  pointsButton: {
    minHeight: 21,
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: '#A8A8A8',
    backgroundColor: '#E5E7EB',
    shadowColor: '#6B7280',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
    elevation: 1,
  },
  pointsButtonText: {
    color: '#111111',
    fontSize: 8,
    fontWeight: '600',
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
  breakdownDisclosure: {
    color: colors.textSecondary,
    fontSize: 10,
    lineHeight: 15,
  },
  breakdownDisclosureStrong: {
    color: colors.black,
    fontWeight: '700',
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
  pointsModalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  pointsModalCard: {
    width: '100%',
    maxWidth: 390,
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
  },
  rentalConfirmationBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  rentalConfirmationViewport: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    backgroundColor: colors.white,
  },
  rentalConfirmationCard: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  rentalConfirmationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  rentalConfirmationHeadingCopy: { flex: 1, minWidth: 0 },
  rentalConfirmationTitle: { color: colors.black, fontSize: 18, fontWeight: '800' },
  rentalConfirmationSubtitle: { color: colors.textSecondary, marginTop: 3, fontSize: 13 },
  rentalConfirmationScroll: { flex: 1, width: '100%' },
  rentalConfirmationContent: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  rentalConfirmationSection: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: 6,
  },
  rentalConfirmationSectionTitle: { color: colors.black, fontSize: 14, fontWeight: '800' },
  rentalConfirmationRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  rentalConfirmationLabel: { flex: 1, color: colors.textSecondary, fontSize: 13 },
  rentalConfirmationValue: { color: colors.black, fontSize: 13, fontWeight: '700', textAlign: 'right' },
  rentalConfirmationBody: { color: colors.black, fontSize: 13, lineHeight: 19 },
  rentalConfirmationFooter: {
    width: '100%',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
  },
  rentalConfirmationButton: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    height: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.black,
  },
  rentalConfirmationButtonDisabled: { opacity: 0.55 },
  rentalConfirmationButtonText: { color: colors.white, fontSize: 16, fontWeight: '800' },
  errorText: {
    color: '#A32222',
    fontSize: 11,
    lineHeight: 15,
  },
  retryFareButton: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
    backgroundColor: colors.black,
  },
  retryFareText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '600',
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
    ...NAVBAR_GLASS_SURFACE,
  },
  footerOptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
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
    ...NAVBAR_GLASS_SURFACE,
    backgroundColor: RIDE_GLASS.calendarSurface,
  },
  bookButton: {
    position: 'relative',
    minHeight: 48,
    flex: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    ...RIDE_BUTTON_SHADOW,
    backgroundColor: '#000000',
  },
  bookButtonDisabled: {
    backgroundColor: '#666666',
  },
  bookButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
