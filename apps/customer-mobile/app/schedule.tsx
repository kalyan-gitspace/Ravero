import { ArrowLeft, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { useBookingSelection } from '../components/booking/BookingSelectionContext';
import { useLocationSelection } from '../components/location/LocationSelectionContext';

const weekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const scheduleTimes = Array.from({ length: 36 }, (_, index) => {
  const totalMinutes = 6 * 60 + index * 30;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
});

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
  }>();
  const { pickup, drop } = useLocationSelection();
  const { selectedCategory, scheduledAt, setScheduledAt } = useBookingSelection();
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
  const [selectedTime, setSelectedTime] = useState(
    () => hasSavedDate
      ? `${String(savedDate.getHours()).padStart(2, '0')}:${String(savedDate.getMinutes()).padStart(2, '0')}`
      : '',
  );
  const [error, setError] = useState<string | null>(null);
  const today = new Date();
  const currentTimestamp = today.getTime();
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

  const isTimeInFuture = (date: Date, time: string) => {
    const [hours, minutes] = time.split(':').map(Number);
    const scheduled = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes);
    return scheduled.getTime() > currentTimestamp;
  };

  const useSchedule = () => {
    if (!selectedDate || !selectedTime || !isTimeInFuture(selectedDate, selectedTime)) {
      setError('Choose a future date and time.');
      return;
    }
    const [hours, minutes] = selectedTime.split(':').map(Number);
    const scheduledDate = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
      hours,
      minutes,
    );
    const value = scheduledDate.toISOString();
    setScheduledAt(value);
    if (params.returnTo === 'ride-selection') {
      router.back();
      return;
    }
    if (pickup && drop) {
      router.replace({
        pathname: '/route-preview',
        params: {
          category: selectedCategory,
          scheduledAt: value,
          ...(typeof params.stops === 'string' ? { stops: params.stops } : {}),
        },
      });
      return;
    }
    router.replace({
      pathname: '/(tabs)',
      params: {
        scheduledAt: value,
        ...(typeof params.destination === 'string' ? { destination: params.destination } : {}),
        ...(typeof params.stops === 'string' ? { stops: params.stops } : {}),
      },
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
                disabled={
                  visibleMonth.getFullYear() === today.getFullYear() &&
                  visibleMonth.getMonth() === today.getMonth()
                }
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
              const disabled = date < todayAtMidnight;
              const selected = Boolean(selectedDate && isSameDay(selectedDate, date));
              const isToday = isSameDay(todayAtMidnight, date);
              return (
                <Pressable
                  accessibilityLabel={date.toLocaleDateString()}
                  accessibilityRole="button"
                  accessibilityState={{ disabled, selected }}
                  disabled={disabled}
                  key={day}
                  onPress={() => {
                    setSelectedDate(date);
                    setError(null);
                    if (!isSameDay(date, todayAtMidnight)) setSelectedTime('10:00');
                  }}
                  style={[
                    styles.dayCell,
                    styles.dayButton,
                    selected && styles.daySelected,
                    isToday && !selected && styles.dayToday,
                    disabled && styles.dayDisabled,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      selected && styles.dayTextSelected,
                      disabled && styles.dayTextDisabled,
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
          <View style={styles.timeGrid}>
            {scheduleTimes.map((time) => {
              const disabled = !selectedDate || !isTimeInFuture(selectedDate, time);
              const selected = selectedTime === time;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled, selected }}
                  disabled={disabled}
                  key={time}
                  onPress={() => {
                    setSelectedTime(time);
                    setError(null);
                  }}
                  style={[
                    styles.timeOption,
                    selected && styles.timeSelected,
                    disabled && styles.timeDisabled,
                  ]}
                >
                  <Text style={[styles.timeText, selected && styles.timeTextSelected]}>
                    {time}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        {selectedDate && selectedTime ? (
          <Text style={styles.summary}>
            Selected: {selectedDate.toLocaleDateString()} at {selectedTime}
          </Text>
        ) : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={!selectedDate || !selectedTime}
          onPress={useSchedule}
          style={[
            styles.button,
            (!selectedDate || !selectedTime) && styles.buttonDisabled,
          ]}
        >
          <Text style={styles.buttonText}>Use this schedule</Text>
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
