import {
  CalendarDays,
  Car,
  ChevronDown,
  CircleCheck,
  Clock,
  MapPin,
  RotateCcw,
  Star,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Animated,
  ActivityIndicator,
  Easing,
  Modal,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../../components/Icon';
import { useLocationSelection } from '../../components/location/LocationSelectionContext';
import { useBookingSelection } from '../../components/booking/BookingSelectionContext';
import { useTitaniumBalance } from '../../components/titanium/TitaniumBalanceContext';
import { customerApi } from '../../src/api/client';
import type { CustomerBooking } from '../../src/api/types';
import type { SelectedLocation } from '../../src/location/types';
import {
  getRideCategoryForServiceType,
  type RideServiceTypeCode,
} from '../../src/booking/rideSelection';
import {
  getSavedRatings,
  saveRideRating,
  type RideRating,
} from '../../src/ratings/rideRatings';

type VehicleCategoryFilter = 'All' | 'Bike' | 'Scooty' | 'Auto' | 'Car' | 'Rentals';

const categoryOptions: VehicleCategoryFilter[] = ['All', 'Bike', 'Scooty', 'Auto', 'Car', 'Rentals'];
const rideServiceTypeCodes: RideServiceTypeCode[] = [
  'BIKE',
  'SCOOTY',
  'AUTO',
  'CAB_ECO_NON_AC',
  'CAB_ECO_AC',
  'CAB_PREMIUM_NON_AC',
  'CAB_PREMIUM_AC',
  'CAB_XL_NON_AC',
  'CAB_XL_AC',
];

function isRideServiceTypeCode(code: string): code is RideServiceTypeCode {
  return rideServiceTypeCodes.includes(code as RideServiceTypeCode);
}

function matchesCategoryFilter(booking: CustomerBooking, filter: VehicleCategoryFilter): boolean {
  if (filter === 'All') return true;
  const code = booking.serviceType.code.toUpperCase();
  if (filter === 'Bike') return code === 'BIKE';
  if (filter === 'Scooty') return code === 'SCOOTY';
  if (filter === 'Auto') return code === 'AUTO';
  if (filter === 'Car') return code === 'CAB' || code.startsWith('CAB_');
  if (filter === 'Rentals') return code === 'RENTALS';
  return false;
}

function getBookingServiceName(booking: CustomerBooking): string {
  const code = booking.serviceType.code.toUpperCase();
  const names: Record<string, string> = {
    BIKE: 'Bike',
    SCOOTY: 'Scooty',
    AUTO: 'Auto',
    CAB_ECO_NON_AC: 'Ravero-Eco Non AC',
    CAB_ECO_AC: 'Ravero-Eco AC',
    CAB_PREMIUM_NON_AC: 'Premium Non AC',
    CAB_PREMIUM_AC: 'Premium AC',
    CAB_XL_NON_AC: 'Ravero-XL Non AC',
    CAB_XL_AC: 'Ravero-XL AC',
    RENTALS: 'Rentals',
    SCHEDULE: 'Schedule',
    // Transport implementation is retained; display replacement is Parcel.
    TRANSPORT: 'Parcel',
    MACHINERY: 'Machinery',
    OUTSTATION: 'Outstation',
  };
  return names[code] ?? (code.startsWith('CAB') ? 'Cab' : 'Ride');
}

function isCurrentBooking(booking: CustomerBooking): boolean {
  return !['TRIP_COMPLETED', 'COMPLETED', 'CANCELLED'].includes(booking.status);
}

function isCompletedBooking(booking: CustomerBooking): boolean {
  return booking.status === 'TRIP_COMPLETED' || booking.status === 'COMPLETED';
}

function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    REQUESTED: 'Requested',
    ACCEPTED: 'Driver accepted',
    DRIVER_ASSIGNED: 'Driver assigned',
    DRIVER_ARRIVING: 'Driver arriving',
    DRIVER_ARRIVED: 'Driver arrived',
    TRIP_STARTED: 'In progress',
    IN_PROGRESS: 'In progress',
    TRIP_COMPLETED: 'Completed',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
  };
  return labels[status] ?? status.replaceAll('_', ' ');
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export default function BookingsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ bookingNotice?: string }>();
  const insets = useSafeAreaInsets();
  const { selectLocation } = useLocationSelection();
  const {
    selectServiceType,
    selectRentalServiceType,
    setScheduledAt,
    setRentalPackageHours,
  } = useBookingSelection();
  const { refreshBalance } = useTitaniumBalance();

  const [bookings, setBookings] = useState<CustomerBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<VehicleCategoryFilter>('All');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // Ratings state
  const [savedRatings, setSavedRatings] = useState<Record<string, RideRating>>({});
  const [ratingModalBooking, setRatingModalBooking] = useState<CustomerBooking | null>(null);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingFeedback, setRatingFeedback] = useState('');
  const [ratingSubmitting, setRatingSubmitting] = useState(false);
  const [ratingSuccess, setRatingSuccess] = useState(false);

  // Current ride details modal
  const [detailsModalBooking, setDetailsModalBooking] = useState<CustomerBooking | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [waitingRequestId, setWaitingRequestId] = useState<string | null>(null);
  const [waitingRequestError, setWaitingRequestError] = useState<string | null>(null);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  const [bookingNotice, setBookingNotice] = useState<string | null>(null);
  const [bookingNoticeOpacity] = useState(() => new Animated.Value(0));
  const bookingNoticeAnimation = useRef<Animated.CompositeAnimation | null>(null);

  const loadBookings = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [fetchedBookings, ratings] = await Promise.all([
        customerApi.getBookings(),
        getSavedRatings(),
      ]);
      setBookings(fetchedBookings);
      setDetailsModalBooking((current) =>
        current
          ? fetchedBookings.find((booking) => booking.id === current.id) ?? current
          : null,
      );
      setSavedRatings(ratings);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load bookings.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const requestRentalWaiting = async (booking: CustomerBooking) => {
    setWaitingRequestError(null);
    setWaitingRequestId(booking.id);
    try {
      await customerApi.requestRentalWaiting(booking.id);
      const updatedBooking = await customerApi.getBooking(booking.id);
      setBookings((current) =>
        current.map((item) => item.id === updatedBooking.id ? updatedBooking : item),
      );
      setDetailsModalBooking(updatedBooking);
    } catch (requestError) {
      setWaitingRequestError(
        requestError instanceof Error ? requestError.message : 'Could not request driver waiting.',
      );
    } finally {
      setWaitingRequestId(null);
    }
  };

  useFocusEffect(
    useCallback(() => {
      void loadBookings();
      void refreshBalance().catch((loadError: unknown) => {
        console.error('Could not refresh Titanium Points after opening bookings.', loadError);
      });
    }, [loadBookings, refreshBalance]),
  );

  useEffect(() => {
    if (params.bookingNotice !== 'scheduled' && params.bookingNotice !== 'rescheduled') return;
    const notice = params.bookingNotice;
    const frame = requestAnimationFrame(() => {
      setBookingNotice(
        notice === 'scheduled'
          ? 'Your ride has been scheduled successfully!'
          : 'Your ride has been rescheduled successfully!',
      );
      bookingNoticeAnimation.current?.stop();
      bookingNoticeOpacity.setValue(0);
      bookingNoticeAnimation.current = Animated.sequence([
        Animated.timing(bookingNoticeOpacity, {
          toValue: 1,
          duration: 250,
          easing: Easing.out(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.delay(5000),
        Animated.timing(bookingNoticeOpacity, {
          toValue: 0,
          duration: 400,
          easing: Easing.in(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]);
      bookingNoticeAnimation.current.start(({ finished }) => {
        if (finished) {
          setBookingNotice(null);
          router.setParams({ bookingNotice: undefined });
        }
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      bookingNoticeAnimation.current?.stop();
    };
  }, [bookingNoticeOpacity, params.bookingNotice, router]);

  // Polling for active rides
  useEffect(() => {
    const timer = setInterval(() => {
      if (bookings.some(isCurrentBooking)) {
        void loadBookings(true);
      }
    }, 15_000);
    return () => clearInterval(timer);
  }, [bookings, loadBookings]);

  // Filter bookings by selected category
  const categoryFilteredBookings = bookings.filter((b) => matchesCategoryFilter(b, selectedCategory));
  const currentRides = categoryFilteredBookings.filter(isCurrentBooking);
  const historyRides = categoryFilteredBookings.filter((b) => !isCurrentBooking(b));

  const handleBookAgain = (booking: CustomerBooking) => {
    if (!isRideServiceTypeCode(booking.serviceType.code)) {
      setError('This ride category is no longer available. Choose an active service category instead.');
      return;
    }

    if (booking.pickup.latitude && booking.pickup.longitude) {
      const pickupLoc: SelectedLocation = {
        label: booking.pickup.label,
        address: booking.pickup.address,
        latitude: booking.pickup.latitude,
        longitude: booking.pickup.longitude,
        placeId: booking.pickup.placeId,
      };
      selectLocation('pickup', pickupLoc);
    }

    if (booking.dropoff.latitude && booking.dropoff.longitude) {
      const dropLoc: SelectedLocation = {
        label: booking.dropoff.label,
        address: booking.dropoff.address,
        latitude: booking.dropoff.latitude,
        longitude: booking.dropoff.longitude,
        placeId: booking.dropoff.placeId,
      };
      selectLocation('drop', dropLoc);
    }

    const categoryName = getRideCategoryForServiceType(booking.serviceType.code);

    router.replace({
      pathname: '/(tabs)',
      params: { category: categoryName },
    });
  };

  const openRatingModal = (booking: CustomerBooking) => {
    setRatingModalBooking(booking);
    const existing = savedRatings[booking.id];
    if (existing) {
      setRatingStars(existing.rating);
      setRatingFeedback(existing.feedback ?? '');
    } else {
      setRatingStars(5);
      setRatingFeedback('');
    }
    setRatingSuccess(false);
  };

  const handleSubmitRating = async () => {
    if (!ratingModalBooking) return;
    setRatingSubmitting(true);
    try {
      const saved = await saveRideRating(
        ratingModalBooking.id,
        ratingStars,
        ratingFeedback,
      );
      setSavedRatings((prev) => ({ ...prev, [ratingModalBooking.id]: saved }));
      setRatingSuccess(true);
      setTimeout(() => {
        setRatingModalBooking(null);
      }, 1200);
    } catch {
      // Handle error gracefully
    } finally {
      setRatingSubmitting(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    setCancellingId(bookingId);
    setCancelNotice(null);
    try {
      const updated = await customerApi.cancelBooking(bookingId);
      setBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
      setDetailsModalBooking(null);
      setCancelNotice('Booking request cancelled.');
      void refreshBalance().catch((balanceError: unknown) => {
        console.error('Booking was cancelled, but Titanium Points could not be refreshed.', balanceError);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel booking.');
    } finally {
      setCancellingId(null);
    }
  };

  const openReschedule = (booking: CustomerBooking) => {
    if (!isRideServiceTypeCode(booking.serviceType.code)) {
      setError('This ride category cannot be rescheduled.');
      return;
    }
    if (booking.stops.length > 0) {
      setError('This booking includes stops that cannot currently be rescheduled.');
      return;
    }
    if (
      typeof booking.pickup.latitude !== 'number' ||
      typeof booking.pickup.longitude !== 'number' ||
      typeof booking.dropoff.latitude !== 'number' ||
      typeof booking.dropoff.longitude !== 'number'
    ) {
      setError('This booking is missing saved location coordinates and cannot be rescheduled.');
      return;
    }
    const pickupLocation: SelectedLocation = {
      label: booking.pickup.label,
      address: booking.pickup.address,
      latitude: booking.pickup.latitude,
      longitude: booking.pickup.longitude,
      ...(booking.pickup.placeId ? { placeId: booking.pickup.placeId } : {}),
    };
    const dropLocation: SelectedLocation = {
      label: booking.dropoff.label,
      address: booking.dropoff.address,
      latitude: booking.dropoff.latitude,
      longitude: booking.dropoff.longitude,
      ...(booking.dropoff.placeId ? { placeId: booking.dropoff.placeId } : {}),
    };
    selectLocation('pickup', pickupLocation);
    selectLocation('drop', dropLocation);
    if (booking.rental) selectRentalServiceType(booking.serviceType.code);
    else selectServiceType(booking.serviceType.code);
    setRentalPackageHours(booking.fareEstimate.rentalPackageHours ?? 2);
    setScheduledAt(booking.scheduledAt);
    setDetailsModalBooking(null);
    router.push({
      pathname: '/route-preview',
      params: {
        category: booking.rental
          ? 'Rentals'
          : getRideCategoryForServiceType(booking.serviceType.code),
        serviceTypeCode: booking.serviceType.code,
        rescheduleBookingId: booking.id,
        ...(booking.scheduledAt ? { scheduledAt: booking.scheduledAt } : {}),
      },
    });
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 112 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
      <Text style={styles.title}>Your bookings</Text>
      <Text style={styles.subtitle}>Track upcoming requests and review your ride history.</Text>

      {/* Vehicle Category Dropdown Filter */}
      <View style={styles.dropdownContainer}>
        <Pressable
          accessibilityHint="Select a vehicle category to filter rides"
          accessibilityLabel="Vehicle category filter"
          accessibilityRole="button"
          onPress={() => setDropdownOpen(!dropdownOpen)}
          style={styles.dropdownButton}
        >
          <View style={styles.dropdownButtonCopy}>
            <Text style={styles.dropdownLabel}>Category:</Text>
            <Text style={styles.dropdownValue}>{selectedCategory}</Text>
          </View>
          <Icon color={colors.black} icon={ChevronDown} size={18} />
        </Pressable>

        {dropdownOpen ? (
          <View style={styles.dropdownMenu}>
            {categoryOptions.map((option) => {
              const selected = selectedCategory === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => {
                    setSelectedCategory(option);
                    setDropdownOpen(false);
                  }}
                  style={[styles.dropdownItem, selected && styles.dropdownItemSelected]}
                >
                  <Text
                    style={[
                      styles.dropdownItemText,
                      selected && styles.dropdownItemTextSelected,
                    ]}
                  >
                    {option}
                  </Text>
                  {selected ? <Icon color={colors.black} icon={Star} size={14} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      {cancelNotice ? <Text style={styles.noticeText}>{cancelNotice}</Text> : null}

      {loading ? (
        <View style={styles.loadingState}>
          <ActivityIndicator color={colors.black} />
          <Text style={styles.loadingText}>Loading bookings…</Text>
        </View>
      ) : error ? (
        <View style={styles.errorState}>
          <Text style={styles.errorStateText}>{error}</Text>
          <Pressable onPress={() => void loadBookings()} style={styles.retryButton}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {/* Section 1: Current Rides */}
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>Current</Text>
            {currentRides.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconWrap}>
                  <Icon color={colors.textSecondary} icon={Clock} size={22} />
                </View>
                <Text style={styles.emptyTitle}>No current rides</Text>
                <Text style={styles.emptySubtitle}>
                  Your upcoming and active rides will appear here.
                </Text>
              </View>
            ) : (
              <View style={styles.cardList}>
                {currentRides.map((booking) => (
                  <Pressable
                    accessibilityHint="Tap to view ride details"
                    accessibilityRole="button"
                    key={booking.id}
                    onPress={() => setDetailsModalBooking(booking)}
                    style={({ pressed }) => [styles.bookingCard, pressed && styles.cardPressed]}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.cardCategoryWrap}>
                        <View style={styles.categoryIconWrap}>
                          <Icon color={colors.black} icon={Car} size={18} />
                        </View>
                        <View>
                          <Text style={styles.categoryName}>{getBookingServiceName(booking)}</Text>
                          <Text style={styles.bookingDate}>
                            {booking.scheduledAt
                              ? `Scheduled · ${formatDateTime(booking.scheduledAt)}`
                              : formatDateTime(booking.createdAt)}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.currentStatusBadge}>
                        <Text style={styles.currentStatusText}>{getStatusLabel(booking.status)}</Text>
                      </View>
                    </View>

                    <View style={styles.routeContainer}>
                      <View style={styles.routeRow}>
                        <View style={styles.pickupPin} />
                        <Text numberOfLines={1} style={styles.routeLocationText}>
                          {booking.pickup.label || booking.pickup.address}
                        </Text>
                      </View>
                      <View style={styles.routeDashLine} />
                      <View style={styles.routeRow}>
                        <View style={styles.dropPin} />
                        <Text numberOfLines={1} style={styles.routeLocationText}>
                          {booking.dropoff.label || booking.dropoff.address}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.cardFooter}>
                      <View>
                        <Text style={styles.fareLabel}>Estimated Fare</Text>
                        <Text style={styles.fareValue}>
                          ₹ {booking.fareEstimate.totalAmount.toFixed(2)}
                        </Text>
                      </View>
                      <Text style={styles.viewDetailsText}>View details →</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          {/* Section 2: History Rides */}
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>History</Text>
            {historyRides.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconWrap}>
                  <Icon color={colors.textSecondary} icon={CalendarDays} size={22} />
                </View>
                <Text style={styles.emptyTitle}>
                  {selectedCategory === 'All'
                    ? 'No ride history'
                    : `No ${selectedCategory} ride history`}
                </Text>
                <Text style={styles.emptySubtitle}>
                  Your past completed and cancelled rides will appear here.
                </Text>
              </View>
            ) : (
              <View style={styles.cardList}>
                {historyRides.map((booking) => {
                  const completed = isCompletedBooking(booking);
                  const ratingEntry = savedRatings[booking.id];

                  return (
                    <View key={booking.id} style={styles.bookingCard}>
                      <View style={styles.cardHeader}>
                        <View style={styles.cardCategoryWrap}>
                          <View style={styles.categoryIconWrap}>
                            <Icon color={colors.black} icon={Car} size={18} />
                          </View>
                          <View>
                            <Text style={styles.categoryName}>{getBookingServiceName(booking)}</Text>
                            <Text style={styles.bookingDate}>{formatDateTime(booking.createdAt)}</Text>
                          </View>
                        </View>
                        <View
                          style={[
                            styles.historyStatusBadge,
                            !completed && styles.cancelledStatusBadge,
                          ]}
                        >
                          <Text
                            style={[
                              styles.historyStatusText,
                              !completed && styles.cancelledStatusText,
                            ]}
                          >
                            {getStatusLabel(booking.status)}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.routeContainer}>
                        <View style={styles.routeRow}>
                          <View style={styles.pickupPin} />
                          <Text numberOfLines={1} style={styles.routeLocationText}>
                            {booking.pickup.label || booking.pickup.address}
                          </Text>
                        </View>
                        <View style={styles.routeDashLine} />
                        <View style={styles.routeRow}>
                          <View style={styles.dropPin} />
                          <Text numberOfLines={1} style={styles.routeLocationText}>
                            {booking.dropoff.label || booking.dropoff.address}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.cardFooter}>
                        <View>
                          <Text style={styles.fareLabel}>Final fare</Text>
                          <Text style={styles.fareValue}>
                            ₹ {booking.fareEstimate.totalAmount.toFixed(2)}
                          </Text>
                        </View>
                        <Text style={styles.refText}>Ref: {booking.id.slice(0, 8).toUpperCase()}</Text>
                      </View>

                      {/* Action Buttons for Completed Rides */}
                      {completed ? (
                        <View style={styles.actionButtonsRow}>
                          <Pressable
                            accessibilityHint="Prefills booking with these details"
                            accessibilityLabel="Book again"
                            accessibilityRole="button"
                            onPress={() => handleBookAgain(booking)}
                            style={styles.bookAgainButton}
                          >
                            <Icon color={colors.white} icon={RotateCcw} size={14} />
                            <Text style={styles.bookAgainText}>Book again</Text>
                          </Pressable>

                          <Pressable
                            accessibilityHint="Rate this completed ride"
                            accessibilityLabel={ratingEntry ? 'Rating submitted' : 'Rate ride'}
                            accessibilityRole="button"
                            onPress={() => openRatingModal(booking)}
                            style={[
                              styles.rateRideButton,
                              ratingEntry && styles.rateRideButtonCompleted,
                            ]}
                          >
                            <Icon
                              color={ratingEntry ? '#B8860B' : colors.black}
                              icon={Star}
                              size={14}
                            />
                            <Text
                              style={[
                                styles.rateRideText,
                                ratingEntry && styles.rateRideTextCompleted,
                              ]}
                            >
                              {ratingEntry ? `Rated ★ ${ratingEntry.rating}` : 'Rate ride'}
                            </Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </>
      )}

      </ScrollView>

      {/* Ride Details Modal */}
      <Modal
        animationType="slide"
        onRequestClose={() => setDetailsModalBooking(null)}
        transparent
        visible={detailsModalBooking !== null}
      >
        <View style={styles.modalScrim}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>
                  {detailsModalBooking ? getBookingServiceName(detailsModalBooking) : 'Ride'} Request Details
                </Text>
                <Text style={styles.modalSubtitle}>
                  Ref: {detailsModalBooking?.id.slice(0, 8).toUpperCase()}
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Close details"
                onPress={() => setDetailsModalBooking(null)}
                style={styles.modalClose}
              >
                <Icon color={colors.textSecondary} icon={X} size={18} />
              </Pressable>
            </View>

            {detailsModalBooking ? (
              <ScrollView showsVerticalScrollIndicator={false} style={styles.detailsScroll}>
                <View style={styles.statusBox}>
                  <Text style={styles.statusBoxLabel}>CURRENT STATUS</Text>
                  <Text style={styles.statusBoxValue}>
                    {getStatusLabel(detailsModalBooking.status)}
                  </Text>
                </View>

                <View style={styles.detailCard}>
                  <Text style={styles.detailSectionTitle}>Route</Text>
                  <View style={styles.detailRow}>
                    <Icon color={colors.black} icon={MapPin} size={16} />
                    <View style={styles.detailCopy}>
                      <Text style={styles.detailLabel}>PICKUP</Text>
                      <Text style={styles.detailValue}>{detailsModalBooking.pickup.address}</Text>
                    </View>
                  </View>
                  {detailsModalBooking.stops.map((stop, idx) => (
                    <View key={idx} style={styles.detailRow}>
                      <Icon color={colors.textSecondary} icon={MapPin} size={16} />
                      <View style={styles.detailCopy}>
                        <Text style={styles.detailLabel}>STOP {idx + 1}</Text>
                        <Text style={styles.detailValue}>{stop.address}</Text>
                      </View>
                    </View>
                  ))}
                  <View style={styles.detailRow}>
                    <Icon color={colors.black} icon={MapPin} size={16} />
                    <View style={styles.detailCopy}>
                      <Text style={styles.detailLabel}>DROP-OFF</Text>
                      <Text style={styles.detailValue}>{detailsModalBooking.dropoff.address}</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.detailCard}>
                  <Text style={styles.detailSectionTitle}>Trip Details</Text>
                  <View style={styles.fareBreakdownRow}>
                    <Text style={styles.fareBreakdownLabel}>Vehicle category</Text>
                    <Text style={styles.fareBreakdownValue}>
                      {getBookingServiceName(detailsModalBooking)}
                    </Text>
                  </View>
                  {detailsModalBooking.rental ? (
                    <View style={styles.fareBreakdownRow}>
                      <Text style={styles.fareBreakdownLabel}>Selected package</Text>
                      <Text style={styles.fareBreakdownValue}>
                        {detailsModalBooking.fareEstimate.rentalPackageHours ?? 2} Hours
                      </Text>
                    </View>
                  ) : null}
                  {detailsModalBooking.scheduledAt ? (
                    <View style={styles.fareBreakdownRow}>
                      <Text style={styles.fareBreakdownLabel}>Scheduled time</Text>
                      <Text style={styles.fareBreakdownValue}>
                        {formatDateTime(detailsModalBooking.scheduledAt)}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.fareBreakdownRow}>
                    <Text style={styles.fareBreakdownLabel}>Payment method</Text>
                    <Text style={styles.fareBreakdownValue}>
                      {detailsModalBooking.paymentMode}
                    </Text>
                  </View>
                  <View style={styles.fareBreakdownRow}>
                    <Text style={styles.fareBreakdownLabel}>Payment status</Text>
                    <Text style={styles.fareBreakdownValue}>
                      {getStatusLabel(detailsModalBooking.paymentStatus)}
                    </Text>
                  </View>
                </View>

                <View style={styles.detailCard}>
                  <Text style={styles.detailSectionTitle}>Price breakdown</Text>
                  {detailsModalBooking.rental ? (
                    <>
                      <Text style={styles.detailDistanceLabel}>
                        {detailsModalBooking.fareEstimate.rentalPackageHours ?? 2} Hours · {detailsModalBooking.fareEstimate.rentalIncludedKm ?? ((detailsModalBooking.fareEstimate.rentalPackageHours ?? 2) * 10)} km included
                      </Text>
                      <View style={styles.fareBreakdownRow}>
                        <Text style={styles.fareBreakdownLabel}>Recorded waiting duration</Text>
                        <Text style={styles.fareBreakdownValue}>
                          {Math.ceil(detailsModalBooking.waitingSessions.reduce((total, session) =>
                            total + (session.durationSeconds ?? 0), 0) / 60)} min
                        </Text>
                      </View>
                      <View style={styles.fareBreakdownRow}>
                        <Text style={styles.fareBreakdownLabel}>Package fare</Text>
                        <Text style={styles.fareBreakdownValue}>₹ {((detailsModalBooking.fareEstimate.rentalPackageFare ?? 0)).toFixed(2)}</Text>
                      </View>
                      {(detailsModalBooking.fareEstimate.extraDistanceAmount ?? 0) > 0 ? (
                        <View style={styles.fareBreakdownRow}>
                          <Text style={styles.fareBreakdownLabel}>
                            Extra distance · {(detailsModalBooking.fareEstimate.extraDistanceKm ?? 0).toFixed(2)} km at ₹{detailsModalBooking.fareEstimate.rentalRatePerKm?.toFixed(2)}/km
                          </Text>
                          <Text style={styles.fareBreakdownValue}>₹ {(detailsModalBooking.fareEstimate.extraDistanceAmount ?? 0).toFixed(2)}</Text>
                        </View>
                      ) : null}
                      {(detailsModalBooking.fareEstimate.extraTimeAmount ?? 0) > 0 ? (
                        <View style={styles.fareBreakdownRow}>
                          <Text style={styles.fareBreakdownLabel}>
                            Extra time · {detailsModalBooking.fareEstimate.extraTimeMinutes ?? 0} min at ₹{detailsModalBooking.fareEstimate.waitingRatePerMinute?.toFixed(2)}/min
                          </Text>
                          <Text style={styles.fareBreakdownValue}>₹ {(detailsModalBooking.fareEstimate.extraTimeAmount ?? 0).toFixed(2)}</Text>
                        </View>
                      ) : null}
                    </>
                  ) : (
                    <Text style={styles.detailDistanceLabel}>
                      Fare for {detailsModalBooking.fareEstimate.distanceKm.toFixed(2)} km ride
                    </Text>
                  )}
                  {!detailsModalBooking.rental ? detailsModalBooking.fareEstimate.distanceBreakdown?.map((item, index) => (
                    <View key={`${item.label}-${index}`} style={styles.fareBreakdownRow}>
                      <Text style={styles.fareBreakdownLabel}>{item.label}</Text>
                      <Text style={styles.fareBreakdownValue}>₹ {item.amount.toFixed(2)}</Text>
                    </View>
                  )) : null}
                  {detailsModalBooking.fareEstimate.timeAmount > 0 ? (
                    <View style={styles.fareBreakdownRow}>
                      <Text style={styles.fareBreakdownLabel}>Journey time</Text>
                      <Text style={styles.fareBreakdownValue}>
                        ₹ {detailsModalBooking.fareEstimate.timeAmount.toFixed(2)}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.fareBreakdownRow}>
                    <Text style={styles.fareBreakdownLabel}>Platform fee</Text>
                    <Text style={styles.fareBreakdownValue}>
                      ₹ {(detailsModalBooking.fareEstimate.platformFeeAmount ?? 0).toFixed(2)}
                    </Text>
                  </View>
                  {detailsModalBooking.titaniumPointsRedeemed > 0 ? (
                    <View style={styles.fareBreakdownRow}>
                      <Text style={styles.fareBreakdownLabel}>
                        {detailsModalBooking.titaniumPointsRedeemed} - Titanium points discount
                      </Text>
                      <Text style={styles.fareBreakdownValue}>
                        -₹ {detailsModalBooking.titaniumDiscountAmount.toFixed(2)}
                      </Text>
                    </View>
                  ) : null}
                  <View style={[styles.fareBreakdownRow, styles.finalFareRow]}>
                    <Text style={[styles.fareBreakdownLabel, styles.finalFareLabel]}>
                      Final payable amount
                    </Text>
                    <Text style={styles.fareBreakdownValue}>
                      ₹ {detailsModalBooking.fareEstimate.totalAmount.toFixed(2)}
                    </Text>
                  </View>
                  <View style={styles.fareBreakdownRow}>
                    <Text style={styles.fareBreakdownLabel}>Distance</Text>
                    <Text style={styles.fareBreakdownValue}>
                      {detailsModalBooking.fareEstimate.distanceKm.toFixed(1)} km
                    </Text>
                  </View>
                </View>

                {detailsModalBooking.rental &&
                detailsModalBooking.status === 'TRIP_STARTED' ? (
                  <View style={styles.detailCard}>
                    <Text style={styles.detailSectionTitle}>Need the driver to wait?</Text>
                    <Text style={styles.detailDistanceLabel}>
                      Waiting time is included in the selected package duration.
                    </Text>
                    {detailsModalBooking.waitingSessions.map((session) => (
                      <Text key={session.id} style={styles.fareBreakdownLabel}>
                        {session.status === 'ENDED'
                          ? `Ended · ${Math.ceil(session.durationSeconds / 60)} min · ₹${session.chargeAmount.toFixed(2)}`
                          : session.status === 'ACCEPTED'
                            ? 'Driver accepted · waiting timer is running'
                            : session.status === 'DECLINED'
                              ? 'Driver declined the waiting request'
                              : 'Waiting request sent to the driver'}
                      </Text>
                    ))}
                    {!detailsModalBooking.waitingSessions.some(
                      (session) => ['REQUESTED', 'ACCEPTED'].includes(session.status),
                    ) ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={waitingRequestId === detailsModalBooking.id}
                        onPress={() => void requestRentalWaiting(detailsModalBooking)}
                        style={styles.rescheduleButton}
                      >
                        <Text style={styles.rescheduleButtonText}>
                          {waitingRequestId === detailsModalBooking.id
                            ? 'Sending request…'
                            : 'Request Waiting'}
                        </Text>
                      </Pressable>
                    ) : null}
                    {waitingRequestError ? (
                      <Text accessibilityRole="alert" style={styles.errorStateText}>
                        {waitingRequestError}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {detailsModalBooking.status === 'REQUESTED' ? (
                  <View style={styles.detailActions}>
                    {detailsModalBooking.scheduledAt ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => openReschedule(detailsModalBooking)}
                        style={styles.rescheduleButton}
                      >
                        <Text style={styles.rescheduleButtonText}>
                          Edit location / Reschedule ride
                        </Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      disabled={cancellingId === detailsModalBooking.id}
                      onPress={() => void handleCancelBooking(detailsModalBooking.id)}
                      style={styles.cancelRequestButton}
                    >
                      {cancellingId === detailsModalBooking.id ? (
                        <ActivityIndicator color="#B00020" size="small" />
                      ) : (
                        <Text style={styles.cancelRequestText}>Cancel booking request</Text>
                      )}
                    </Pressable>
                  </View>
                ) : null}
                </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Rate Ride Modal */}
      <Modal
        animationType="slide"
        onRequestClose={() => setRatingModalBooking(null)}
        transparent
        visible={ratingModalBooking !== null}
      >
        <View style={styles.modalScrim}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Rate your ride</Text>
                <Text style={styles.modalSubtitle}>
                  {ratingModalBooking ? getBookingServiceName(ratingModalBooking) : 'Ride'} · {ratingModalBooking?.id.slice(0, 8).toUpperCase()}
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Close rating modal"
                onPress={() => setRatingModalBooking(null)}
                style={styles.modalClose}
              >
                <Icon color={colors.textSecondary} icon={X} size={18} />
              </Pressable>
            </View>

            {ratingSuccess ? (
              <View style={styles.ratingSuccessBox}>
                <Icon color="#008000" icon={Star} size={32} />
                <Text style={styles.ratingSuccessTitle}>Rating submitted!</Text>
                <Text style={styles.ratingSuccessSub}>
                  Thank you for rating your ride with {ratingStars} stars.
                </Text>
              </View>
            ) : (
              <>
                <Text style={styles.ratingPrompt}>How was your experience?</Text>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Pressable
                      accessibilityLabel={`${star} stars`}
                      key={star}
                      onPress={() => setRatingStars(star)}
                      style={styles.starTouch}
                    >
                      <Icon
                        color={star <= ratingStars ? '#000000' : '#CCCCCC'}
                        icon={Star}
                        size={32}
                      />
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.feedbackLabel}>Feedback (optional)</Text>
                <TextInput
                  accessibilityLabel="Ride feedback"
                  multiline
                  numberOfLines={3}
                  onChangeText={setRatingFeedback}
                  placeholder="Tell us what went well or could be improved..."
                  placeholderTextColor={colors.textSecondary}
                  style={styles.feedbackInput}
                  value={ratingFeedback}
                />

                <Text style={styles.ratingDevNotice}>
                  Development note: Rating is saved locally for development. Backend rating endpoint is not yet connected.
                </Text>

                <Pressable
                  accessibilityRole="button"
                  disabled={ratingSubmitting}
                  onPress={() => void handleSubmitRating()}
                  style={styles.submitRatingButton}
                >
                  {ratingSubmitting ? (
                    <ActivityIndicator color={colors.white} size="small" />
                  ) : (
                    <Text style={styles.submitRatingText}>Submit Rating</Text>
                  )}
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>

      {bookingNotice ? (
        <Animated.View
          accessibilityRole="alert"
          style={[
            styles.bookingNotice,
            {
              opacity: bookingNoticeOpacity,
              transform: [{
                translateY: bookingNoticeOpacity.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-14, 0],
                }),
              }],
              top: insets.top + spacing.sm,
            },
          ]}
        >
          <View style={styles.bookingNoticeIcon}>
            <Icon color="#FFFFFF" icon={CircleCheck} size={19} />
          </View>
          <Text style={styles.bookingNoticeText}>{bookingNotice}</Text>
          <Pressable
            accessibilityLabel="Dismiss confirmation"
            accessibilityRole="button"
            onPress={() => {
              bookingNoticeAnimation.current?.stop();
              setBookingNotice(null);
              router.setParams({ bookingNotice: undefined });
            }}
            style={styles.bookingNoticeClose}
          >
            <Icon color="#FFFFFF" icon={X} size={18} />
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.white,
  },
  content: {
    padding: spacing.lg,
    paddingTop: spacing.xl,
    backgroundColor: colors.white,
  },
  title: {
    color: colors.black,
    fontSize: 26,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  dropdownContainer: {
    marginBottom: spacing.lg,
    zIndex: 10,
  },
  dropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.greyLight,
  },
  dropdownButtonCopy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dropdownLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  dropdownValue: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '700',
  },
  dropdownMenu: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.white,
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  dropdownItemSelected: {
    backgroundColor: colors.greyLight,
  },
  dropdownItemText: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '500',
  },
  dropdownItemTextSelected: {
    fontWeight: '700',
  },
  section: {
    marginBottom: spacing.xl,
  },
  sectionHeading: {
    color: colors.black,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: spacing.md,
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.greyLight,
  },
  emptyIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emptyTitle: {
    color: colors.black,
    fontSize: 15,
    fontWeight: '700',
  },
  emptySubtitle: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
  },
  cardList: {
    gap: spacing.md,
  },
  bookingCard: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
  },
  cardPressed: {
    opacity: 0.85,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cardCategoryWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  categoryIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.greyLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryName: {
    color: colors.black,
    fontSize: 15,
    fontWeight: '700',
  },
  bookingDate: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 11,
  },
  currentStatusBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.black,
  },
  currentStatusText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  historyStatusBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.greyLight,
  },
  historyStatusText: {
    color: colors.black,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  cancelledStatusBadge: {
    backgroundColor: '#FDECEC',
  },
  cancelledStatusText: {
    color: '#B00020',
  },
  routeContainer: {
    paddingVertical: spacing.md,
    gap: 4,
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pickupPin: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.black,
  },
  dropPin: {
    width: 8,
    height: 8,
    borderWidth: 2,
    borderColor: colors.black,
    borderRadius: 2,
  },
  routeDashLine: {
    width: 1,
    height: 12,
    marginLeft: 3.5,
    backgroundColor: colors.border,
  },
  routeLocationText: {
    flex: 1,
    color: colors.black,
    fontSize: 13,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  fareLabel: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  fareValue: {
    marginTop: 2,
    color: colors.black,
    fontSize: 15,
    fontWeight: '700',
  },
  viewDetailsText: {
    color: colors.black,
    fontSize: 12,
    fontWeight: '600',
  },
  refText: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  bookAgainButton: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radii.md,
    backgroundColor: colors.black,
  },
  bookAgainText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  rateRideButton: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  rateRideButtonCompleted: {
    backgroundColor: colors.greyLight,
    borderColor: '#E0E0E0',
  },
  rateRideText: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
  },
  rateRideTextCompleted: {
    color: '#8B6508',
  },
  loadingState: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  errorState: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.md,
  },
  errorStateText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  retryButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.black,
    borderRadius: radii.md,
  },
  retryText: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
  },
  noticeText: {
    color: colors.black,
    fontSize: 12,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  modalScrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalContent: {
    width: '100%',
    maxWidth: 430,
    backgroundColor: colors.white,
    borderRadius: radii.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  modalTitle: {
    color: colors.black,
    fontSize: 18,
    fontWeight: '700',
  },
  modalSubtitle: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 12,
  },
  modalClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.greyLight,
  },
  detailsScroll: {
    marginTop: spacing.sm,
  },
  statusBox: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.greyLight,
    marginBottom: spacing.md,
  },
  statusBoxLabel: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  statusBoxValue: {
    marginTop: 2,
    color: colors.black,
    fontSize: 15,
    fontWeight: '700',
  },
  detailCard: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    marginBottom: spacing.md,
  },
  detailSectionTitle: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  detailDistanceLabel: {
    marginBottom: spacing.sm,
    color: colors.textSecondary,
    fontSize: 12,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  detailCopy: {
    flex: 1,
  },
  detailLabel: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
  },
  detailValue: {
    marginTop: 2,
    color: colors.black,
    fontSize: 13,
    lineHeight: 18,
  },
  fareBreakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  fareBreakdownLabel: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  fareBreakdownValue: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
  },
  finalFareRow: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  finalFareLabel: {
    color: colors.black,
    fontWeight: '700',
  },
  cancelRequestButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#B00020',
    borderRadius: radii.md,
    marginTop: spacing.sm,
  },
  detailActions: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  rescheduleButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.black,
    borderRadius: radii.md,
    marginTop: spacing.sm,
  },
  rescheduleButtonText: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
  },
  bookingNotice: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    zIndex: 30,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: '#187A3D',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 8,
  },
  bookingNoticeIcon: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: '#0F6330',
  },
  bookingNoticeText: {
    flex: 1,
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  bookingNoticeClose: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelRequestText: {
    color: '#B00020',
    fontSize: 13,
    fontWeight: '600',
  },
  ratingPrompt: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  starsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  starTouch: {
    padding: spacing.xs,
  },
  feedbackLabel: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  feedbackInput: {
    minHeight: 70,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.greyLight,
    color: colors.black,
    fontSize: 13,
    textAlignVertical: 'top',
    marginBottom: spacing.md,
  },
  ratingDevNotice: {
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 15,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  submitRatingButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.black,
    borderRadius: radii.md,
  },
  submitRatingText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  ratingSuccessBox: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  ratingSuccessTitle: {
    color: colors.black,
    fontSize: 18,
    fontWeight: '700',
  },
  ratingSuccessSub: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
  },
});
