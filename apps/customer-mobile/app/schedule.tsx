import { ArrowLeft, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { useCustomerAuth } from '../components/auth/AuthProvider';
import { useBookingSelection } from '../components/booking/BookingSelectionContext';
import { useLocationSelection } from '../components/location/LocationSelectionContext';
import { useTitaniumBalance } from '../components/titanium/TitaniumBalanceContext';
import { ApiError, customerApi } from '../src/api/client';
import type { BookingEstimate } from '../src/api/types';
import { createRideBookingRequest, selectShortestValidRoute } from '../src/booking/ridePreview';
import { validateScheduleDateTime } from '../src/booking/schedule';

const weekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
function isSameDay(first: Date, second: Date): boolean {
  return first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate();
}

function formatMonth(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export default function ScheduleRideScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    destination?: string;
    stops?: string;
    returnTo?: string;
    scheduledAt?: string;
    rescheduleBookingId?: string;
    serviceTypeCode?: string;
  }>();
  const { pickup, drop } = useLocationSelection();
  const { customer } = useCustomerAuth();
  const {
    selectedCategory,
    selectedServiceTypeCode,
    paymentMethod,
    scheduledAt,
    fareRouteQuote,
    titaniumPointsByServiceType,
    rentalMode,
    rentalPackageHours,
    setScheduledAt,
  } = useBookingSelection();
  const { refreshBalance } = useTitaniumBalance();
  const [submitting, setSubmitting] = useState(false);
  const submissionInFlight = useRef(false);
  const idempotencyKey = useRef<string | null>(null);
  const idempotencyRequest = useRef<string | null>(null);
  const savedDate = typeof params.scheduledAt === 'string'
    ? new Date(params.scheduledAt)
    : scheduledAt
      ? new Date(scheduledAt)
      : null;
  const hasSavedDate = savedDate && Number.isFinite(savedDate.getTime());
  const [selectedDate, setSelectedDate] = useState<Date | null>(
    () => hasSavedDate ? new Date(savedDate.getFullYear(), savedDate.getMonth(), savedDate.getDate()) : null,
  );
  const [visibleMonth, setVisibleMonth] = useState(
    () => new Date(
      hasSavedDate ? savedDate.getFullYear() : new Date().getFullYear(),
      hasSavedDate ? savedDate.getMonth() : new Date().getMonth(),
      1,
    ),
  );
  const [hoursInput, setHoursInput] = useState(
    () => hasSavedDate ? String(savedDate.getHours() % 12 || 12).padStart(2, '0') : '',
  );
  const [minutesInput, setMinutesInput] = useState(
    () => hasSavedDate ? String(savedDate.getMinutes()).padStart(2, '0') : '00',
  );
  const [meridiem, setMeridiem] = useState<'AM' | 'PM' | null>(
    () => hasSavedDate ? (savedDate.getHours() >= 12 ? 'PM' : 'AM') : null,
  );
  const [error, setError] = useState<string | null>(null);
  const today = new Date();
  const todayAtMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1).getDay();
    const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
    return [
      ...Array.from({ length: firstWeekday }, () => null),
      ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
    ];
  }, [visibleMonth]);

  const changeMonth = (amount: number) => {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  };

  const scheduleValidation = validateScheduleDateTime(
    selectedDate,
    hoursInput,
    minutesInput,
    meridiem,
  );
  const validScheduledDate = scheduleValidation.scheduledDate;
  const scheduleWarning = scheduleValidation.reason === 'past-date'
    ? 'Please select a future date. Past dates cannot be scheduled.'
    : scheduleValidation.reason === 'past-time'
      ? 'Selected time has already passed. Please choose a future time.'
      : null;

  const submitScheduledRide = async () => {
    const validation = validateScheduleDateTime(
      selectedDate,
      hoursInput,
      minutesInput,
      meridiem,
    );
    if (!validation.scheduledDate) {
      setError(
        validation.reason === 'past-date'
          ? 'Please select a future date. Past dates cannot be scheduled.'
          : validation.reason === 'past-time'
            ? 'Selected time has already passed. Please choose a future time.'
            : 'Choose a valid future date and time.',
      );
      return;
    }
    const scheduledDate = validation.scheduledDate;
    const value = scheduledDate.toISOString();
    setScheduledAt(value);
    if (!pickup || !drop) {
      setError('Please select pickup and destination locations.');
      return;
    }
    if (paymentMethod !== 'CASH') {
      setError('Cash is the only currently available payment method.');
      return;
    }
    if (submissionInFlight.current) return;
    submissionInFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const request = createRideBookingRequest(
        selectedServiceTypeCode,
        pickup,
        drop,
        typeof params.stops === 'string'
          ? (() => {
              try { return JSON.parse(params.stops) as never[]; } catch { return []; }
            })()
          : [],
        value,
        rentalMode,
        rentalPackageHours,
      );
      if (!request) throw new Error('This ride category is not available.');
      const titaniumPoints = titaniumPointsByServiceType[selectedServiceTypeCode] ?? 0;
      const bookingRequest = {
        ...request,
        ...(titaniumPoints > 0 ? { titaniumPoints, paymentMode: 'CASH' as const } : {}),
      };
      const getFreshRouteToken = async () => {
        const routes = await customerApi.computeRoute(
          { latitude: pickup.latitude, longitude: pickup.longitude },
          { latitude: drop.latitude, longitude: drop.longitude },
        );
        const route = selectShortestValidRoute(routes);
        if (!route) throw new Error('Could not calculate a valid route.');
        return route.fareRouteToken;
      };
      const reusableRouteToken =
        fareRouteQuote &&
        customer?.id &&
        fareRouteQuote.customerId === customer.id &&
        Date.parse(fareRouteQuote.expiresAt) > Date.now() &&
        fareRouteQuote.pickup.latitude === pickup.latitude &&
        fareRouteQuote.pickup.longitude === pickup.longitude &&
        fareRouteQuote.dropoff.latitude === drop.latitude &&
        fareRouteQuote.dropoff.longitude === drop.longitude
        ? fareRouteQuote.token
        : undefined;
      const canReuseQuote = reusableRouteToken !== undefined;
      let routeToken = reusableRouteToken ?? await getFreshRouteToken();
      let estimate: BookingEstimate;
      try {
        estimate = await customerApi.estimateBooking(bookingRequest, routeToken);
      } catch (estimateError) {
        if (!canReuseQuote || !(estimateError instanceof ApiError) || estimateError.code !== 'FARE_ROUTE_QUOTE_EXPIRED') {
          throw estimateError;
        }
        routeToken = await getFreshRouteToken();
        estimate = await customerApi.estimateBooking(bookingRequest, routeToken);
      }
      if (!Number.isFinite(estimate.totalAmount) || estimate.totalAmount < 0) {
        throw new Error('Could not validate the scheduled ride fare.');
      }
      if (params.rescheduleBookingId) {
        router.replace({
          pathname: '/route-preview',
          params: {
            category: selectedCategory,
            scheduledAt: value,
            rescheduleBookingId: params.rescheduleBookingId,
            ...(params.serviceTypeCode ? { serviceTypeCode: params.serviceTypeCode } : {}),
            ...(typeof params.stops === 'string' ? { stops: params.stops } : {}),
          },
        });
        return;
      }
      const requestFingerprint = JSON.stringify(bookingRequest);
      if (idempotencyRequest.current !== requestFingerprint) {
        idempotencyRequest.current = requestFingerprint;
        idempotencyKey.current = `scheduled-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
      }
      if (!idempotencyKey.current) throw new Error('Could not prepare the scheduled ride request.');
      await customerApi.createBooking(bookingRequest, routeToken, idempotencyKey.current);
      idempotencyKey.current = null;
      idempotencyRequest.current = null;
      void refreshBalance().catch((balanceError: unknown) => {
        console.error('Scheduled ride was saved, but Titanium Points could not be refreshed.', balanceError);
      });
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : 'Could not schedule this ride.');
      return;
    } finally {
      submissionInFlight.current = false;
      setSubmitting(false);
    }
    router.replace({
      pathname: '/(tabs)/bookings',
      params: { bookingNotice: 'scheduled' },
    });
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
        <View>
          <Text style={styles.title}>Schedule a ride</Text>
          <Text style={styles.headerSubtitle}>Choose a future date and time</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.calendarCard}>
          <View style={styles.monthHeader}>
            <Text style={styles.monthTitle}>{formatMonth(visibleMonth)}</Text>
            <View style={styles.monthActions}>
              <Pressable
                accessibilityLabel="Previous month"
                accessibilityRole="button"
                onPress={() => changeMonth(-1)}
                style={styles.monthButton}
              >
                <Icon color={colors.black} icon={ChevronLeft} size={18} />
              </Pressable>
              <Pressable
                accessibilityLabel="Next month"
                accessibilityRole="button"
                onPress={() => changeMonth(1)}
                style={styles.monthButton}
              >
                <Icon color={colors.black} icon={ChevronRight} size={18} />
              </Pressable>
            </View>
          </View>
          <View style={styles.calendarGrid}>
            {weekdays.map((day, index) => (
              <Text key={`${day}-${index}`} style={styles.weekday}>{day}</Text>
            ))}
            {calendarDays.map((day, index) => {
              if (day === null) return <View key={`empty-${index}`} style={styles.dayCell} />;
              const date = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day);
              const pastDate = date < todayAtMidnight;
              const selected = Boolean(selectedDate && isSameDay(selectedDate, date));
              const isToday = isSameDay(todayAtMidnight, date);
              return (
                <Pressable
                  accessibilityLabel={date.toLocaleDateString()}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={day}
                  onPress={() => {
                    setSelectedDate(date);
                    setError(null);
                  }}
                  style={[
                    styles.dayCell,
                    styles.dayButton,
                    selected && styles.daySelected,
                    isToday && !selected && styles.dayToday,
                    pastDate && styles.dayDisabled,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      selected && styles.dayTextSelected,
                      pastDate && styles.dayTextDisabled,
                    ]}
                  >
                    {day}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.timeSection}>
          <View style={styles.sectionHeading}>
            <Icon color={colors.textSecondary} icon={Clock3} size={17} />
            <Text style={styles.sectionTitle}>Select a time</Text>
          </View>
          <View style={styles.timeRow}>
            <View style={styles.timeInputCard}>
              <TextInput
                accessibilityLabel="Hours"
                keyboardType="number-pad"
                maxLength={2}
                value={hoursInput}
                onChangeText={(value) => {
                  const digits = value.replace(/[^0-9]/g, '').slice(0, 2);
                  if (digits.length === 2 && (Number(digits) < 1 || Number(digits) > 12)) return;
                  setHoursInput(digits);
                  setError(null);
                }}
                placeholder="00"
                style={styles.timeInput}
              />
              <Text style={styles.timeSeparator}>:</Text>
              <TextInput
                accessibilityLabel="Minutes"
                keyboardType="number-pad"
                maxLength={2}
                value={minutesInput}
                onChangeText={(value) => {
                  const digits = value.replace(/[^0-9]/g, '').slice(0, 2);
                  if (
                    (digits.length === 1 && Number(digits) > 5) ||
                    (digits.length === 2 && Number(digits) > 59)
                  ) return;
                  setMinutesInput(digits);
                  setError(null);
                }}
                placeholder="00"
                style={styles.timeInput}
              />
            </View>
            <View style={styles.meridiemRow}>
              {(['AM', 'PM'] as const).map((value) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: meridiem === value }}
                  key={value}
                  onPress={() => {
                    setMeridiem(value);
                    setError(null);
                  }}
                  style={[styles.meridiemButton, meridiem === value && styles.meridiemSelected]}
                >
                  <Text style={[styles.meridiemText, meridiem === value && styles.meridiemTextSelected]}>
                    {value}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
        <View style={styles.paymentSection}>
          <Text style={styles.sectionTitle}>Payment method</Text>
          <Pressable accessibilityRole="radio" accessibilityState={{ selected: true }} style={styles.paymentOption}>
            <View style={styles.paymentRadioSelected} />
            <Text style={styles.paymentText}>Cash</Text>
          </Pressable>
          <View style={[styles.paymentOption, styles.paymentDisabled]}>
            <View style={styles.paymentRadio} />
            <Text style={styles.paymentText}>QR Code – Scan & Pay</Text>
            <Text style={styles.comingSoon}>Coming soon</Text>
          </View>
        </View>
        {selectedDate && hoursInput && minutesInput && meridiem ? (
          <Text style={styles.summary}>
            Selected: {selectedDate.toLocaleDateString()} at {hoursInput}:{minutesInput} {meridiem}
          </Text>
        ) : null}
        {scheduleWarning || error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {scheduleWarning ?? error}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={submitting || !validScheduledDate}
          onPress={() => void submitScheduledRide()}
          style={[
            styles.button,
            (submitting || !validScheduledDate) && styles.buttonDisabled,
          ]}
        >
          {submitting
            ? <ActivityIndicator color={colors.white} size="small" />
            : <Text style={styles.buttonText}>
                {params.rescheduleBookingId ? 'Confirm reschedule' : 'Schedule Ride'}
              </Text>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.white,
  },
  header: {
    minHeight: 64,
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
  headerSubtitle: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 11,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  calendarCard: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  monthHeader: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthTitle: {
    color: colors.black,
    fontSize: 15,
    fontWeight: '700',
  },
  monthActions: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  monthButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: colors.greyLight,
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: spacing.sm,
  },
  weekday: {
    width: '14.285%',
    paddingVertical: spacing.xs,
    color: colors.textSecondary,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '700',
  },
  dayCell: {
    width: '14.285%',
    minHeight: 39,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayButton: {
    borderRadius: 20,
  },
  daySelected: {
    backgroundColor: colors.black,
  },
  dayToday: {
    borderWidth: 1,
    borderColor: colors.black,
  },
  dayDisabled: {
    opacity: 0.35,
  },
  dayText: {
    color: colors.black,
    fontSize: 12,
    fontWeight: '500',
  },
  dayTextSelected: {
    color: colors.white,
    fontWeight: '700',
  },
  dayTextDisabled: {
    color: colors.textSecondary,
  },
  timeSection: {
    marginTop: spacing.lg,
  },
  timeInputCard: {
    minHeight: 56,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  timeInputGroup: {
    width: '70%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeInput: {
    width: 62,
    height: 42,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    textAlign: 'center',
    color: colors.black,
    fontSize: 16,
    fontWeight: '700',
  },
  timeSeparator: {
    width: 24,
    textAlign: 'center',
    color: colors.black,
    fontSize: 18,
    fontWeight: '700',
  },
  meridiemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  meridiemButton: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  meridiemSelected: {
    borderColor: colors.black,
    backgroundColor: colors.black,
  },
  meridiemText: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '700',
  },
  meridiemTextSelected: {
    color: colors.white,
  },
  paymentSection: {
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  paymentOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  paymentDisabled: {
    opacity: 0.5,
  },
  paymentRadio: {
    width: 18,
    height: 18,
    borderWidth: 1,
    borderColor: colors.textSecondary,
    borderRadius: 9,
  },
  paymentRadioSelected: {
    width: 18,
    height: 18,
    borderWidth: 5,
    borderColor: colors.black,
    borderRadius: 9,
  },
  paymentText: {
    color: colors.black,
    fontSize: 12,
    fontWeight: '600',
  },
  comingSoon: {
    marginLeft: 'auto',
    color: colors.textSecondary,
    fontSize: 10,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '700',
  },
  timeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  timeOption: {
    width: '23%',
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  timeSelected: {
    borderColor: colors.black,
    backgroundColor: colors.black,
  },
  timeDisabled: {
    opacity: 0.3,
  },
  timeText: {
    color: colors.black,
    fontSize: 11,
    fontWeight: '600',
  },
  timeTextSelected: {
    color: colors.white,
  },
  summary: {
    marginTop: spacing.lg,
    color: colors.textSecondary,
    textAlign: 'center',
    fontSize: 12,
  },
  error: {
    marginTop: spacing.md,
    color: '#A32222',
    textAlign: 'center',
    fontSize: 12,
  },
  button: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.black,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
