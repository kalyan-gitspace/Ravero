import {
  CalendarDays,
  Car,
  ChevronDown,
  Clock,
  MapPin,
  RotateCcw,
  Star,
  X,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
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
import { customerApi } from '../../src/api/client';
import type { CustomerBooking } from '../../src/api/types';
import type { SelectedLocation } from '../../src/location/types';
import {
  getSavedRatings,
  saveRideRating,
  type RideRating,
} from '../../src/ratings/rideRatings';

type VehicleCategoryFilter = 'All' | 'Auto' | 'Car' | 'Rentals';

const categoryOptions: VehicleCategoryFilter[] = ['All', 'Auto', 'Car', 'Rentals'];

function matchesCategoryFilter(booking: CustomerBooking, filter: VehicleCategoryFilter): boolean {
  if (filter === 'All') return true;
  const code = booking.serviceType.code.toUpperCase();
  if (filter === 'Auto') return code === 'AUTO';
  if (filter === 'Car') return code === 'CAB' || code.startsWith('CAB_');
  if (filter === 'Rentals') return code === 'RENTALS';
  return false;
}

function getBookingServiceName(booking: CustomerBooking): string {
  const code = booking.serviceType.code.toUpperCase();
  const names: Record<string, string> = {
    AUTO: 'Auto',
    CAB_ECO_NON_AC: 'Ravero-Eco Non AC',
    CAB_ECO_AC: 'Ravero-Eco AC',
    CAB_PREMIUM_NON_AC: 'Premium Non AC',
    CAB_PREMIUM_AC: 'Premium AC',
    CAB_XL_NON_AC: 'Ravero-XL Non AC',
    CAB_XL_AC: 'Ravero-XL AC',
    RENTALS: 'Rentals',
    PACKAGE: 'Package',
    SCHEDULE: 'Schedule',
    TRANSPORT: 'Transport',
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
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export default function BookingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { selectLocation } = useLocationSelection();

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
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);

  const loadBookings = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [fetchedBookings, ratings] = await Promise.all([
        customerApi.getBookings(),
        getSavedRatings(),
      ]);
      setBookings(fetchedBookings);
      setSavedRatings(ratings);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load bookings.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadBookings());
  }, [loadBookings]);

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
    if (getBookingServiceName(booking) === 'Ride') {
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

    // Map service code to category name
    const code = booking.serviceType.code.toUpperCase();
    let categoryName = 'Auto';
    if (code === 'CAB' || code.startsWith('CAB_')) categoryName = 'Cab';
    else if (code === 'RENTALS') categoryName = 'Rentals';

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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel booking.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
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
                  <Text style={styles.detailSectionTitle}>Fare & Payment</Text>
                  <View style={styles.fareBreakdownRow}>
                    <Text style={styles.fareBreakdownLabel}>Total fare (cash)</Text>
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

                {detailsModalBooking.status === 'REQUESTED' ? (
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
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
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  modalContent: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.lg * 2,
    borderTopRightRadius: radii.lg * 2,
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
  cancelRequestButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#B00020',
    borderRadius: radii.md,
    marginTop: spacing.sm,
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
