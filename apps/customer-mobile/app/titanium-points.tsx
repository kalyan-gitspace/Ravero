import { ArrowLeft, Award, Sparkles } from 'lucide-react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { useCustomerAuth } from '../components/auth/AuthProvider';
import { useBookingSelection } from '../components/booking/BookingSelectionContext';
import { useLocationSelection } from '../components/location/LocationSelectionContext';
import { useTitaniumBalance } from '../components/titanium/TitaniumBalanceContext';
import { TitaniumRedemptionControls } from '../components/titanium/TitaniumRedemptionControls';
import { TitaniumRedemptionToast } from '../components/titanium/TitaniumRedemptionToast';
import { customerApi } from '../src/api/client';
import type { BookingEstimate } from '../src/api/types';
import { createRideBookingRequest, selectShortestValidRoute } from '../src/booking/ridePreview';

export default function TitaniumPointsScreen() {
  const router = useRouter();
  const { customer } = useCustomerAuth();
  const { pickup, drop } = useLocationSelection();
  const { balance, refreshBalance } = useTitaniumBalance();
  const {
    selectedServiceTypeCode,
    titaniumPointsByServiceType,
    scheduledAt,
    fareRouteQuote,
    rentalMode,
    rentalPackageHours,
    setTitaniumPointsForServiceType,
  } = useBookingSelection();
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [fareEstimate, setFareEstimate] = useState<BookingEstimate | null>(null);
  const [fareError, setFareError] = useState<string | null>(null);
  const [fareLoading, setFareLoading] = useState(false);
  const [redemptionToast, setRedemptionToast] = useState<{ id: number; points: number } | null>(null);
  const toastSequence = useRef(0);
  const appliedPoints = titaniumPointsByServiceType[selectedServiceTypeCode] ?? 0;

  const confirmRedemption = async (points: number) => {
    let applied = points;
    if (pickup && drop) {
      const request = createRideBookingRequest(
        selectedServiceTypeCode,
        pickup,
        drop,
        [],
        scheduledAt ?? undefined,
        rentalMode,
        rentalPackageHours,
      );
      if (!request) throw new Error('Choose a supported ride category to apply Titanium Points.');

      const quoteMatches =
        fareRouteQuote &&
        customer?.id &&
        fareRouteQuote.customerId === customer.id &&
        Date.parse(fareRouteQuote.expiresAt) > Date.now() &&
        fareRouteQuote.pickup.latitude === pickup.latitude &&
        fareRouteQuote.pickup.longitude === pickup.longitude &&
        fareRouteQuote.dropoff.latitude === drop.latitude &&
        fareRouteQuote.dropoff.longitude === drop.longitude;
      let routeToken = quoteMatches ? fareRouteQuote.token : null;
      if (!routeToken) {
        const routes = await customerApi.computeRoute(
          { latitude: pickup.latitude, longitude: pickup.longitude },
          { latitude: drop.latitude, longitude: drop.longitude },
        );
        routeToken = selectShortestValidRoute(routes)?.fareRouteToken ?? null;
      }
      if (!routeToken) throw new Error('Could not calculate a valid route.');
      const estimate = await customerApi.estimateBooking({
        ...request,
        titaniumPoints: points,
        paymentMode: 'CASH',
      }, routeToken);
      if (
        !Number.isSafeInteger(estimate.titaniumPointsRedeemed) ||
        !estimate.titaniumPointsRedeemed ||
        estimate.titaniumPointsRedeemed < 1
      ) {
        throw new Error('The fare service did not apply Titanium Points to this estimate.');
      }
      applied = estimate.titaniumPointsRedeemed;
    }

    setTitaniumPointsForServiceType(selectedServiceTypeCode, applied);
    setRedemptionToast({ id: ++toastSequence.current, points: applied });
    return applied;
  };

  useFocusEffect(
    useCallback(() => {
      setBalanceError(null);
      void refreshBalance().catch((error: unknown) => {
        console.error('Could not refresh Titanium Points wallet.', error);
        setBalanceError(
          error instanceof Error ? error.message : 'Could not load Titanium Points balance.',
        );
      });
    }, [refreshBalance]),
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(async () => {
        if (!active) return;
        setFareEstimate(null);
        setFareError(null);
        setFareLoading(Boolean(pickup && drop));

        if (!pickup || !drop) return;

        const request = createRideBookingRequest(
          selectedServiceTypeCode,
          pickup,
          drop,
          [],
          scheduledAt ?? undefined,
          rentalMode,
          rentalPackageHours,
        );
        if (!request) throw new Error('Choose a supported ride category to preview its fare.');

        const routeQuoteMatches =
          fareRouteQuote &&
          customer?.id &&
          fareRouteQuote.customerId === customer.id &&
          Date.parse(fareRouteQuote.expiresAt) > Date.now() &&
          fareRouteQuote.pickup.latitude === pickup.latitude &&
          fareRouteQuote.pickup.longitude === pickup.longitude &&
          fareRouteQuote.dropoff.latitude === drop.latitude &&
          fareRouteQuote.dropoff.longitude === drop.longitude;
        let routeToken = routeQuoteMatches ? fareRouteQuote.token : null;
        if (!routeToken) {
          const routes = await customerApi.computeRoute(
            { latitude: pickup.latitude, longitude: pickup.longitude },
            { latitude: drop.latitude, longitude: drop.longitude },
          );
          routeToken = selectShortestValidRoute(routes)?.fareRouteToken ?? null;
        }
        if (!routeToken) throw new Error('Could not calculate a valid route.');
        const estimate = await customerApi.estimateBooking({
          ...request,
          ...(appliedPoints > 0
            ? { titaniumPoints: appliedPoints, paymentMode: 'CASH' as const }
            : {}),
        }, routeToken);
        if (active) setFareEstimate(estimate);
      })
      .catch((error: unknown) => {
        if (active) setFareError(error instanceof Error ? error.message : 'Could not load the fare.');
      })
      .finally(() => {
        if (active) setFareLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    appliedPoints,
    customer?.id,
    drop,
    fareRouteQuote,
    pickup,
    rentalMode,
    rentalPackageHours,
    scheduledAt,
    selectedServiceTypeCode,
  ]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      {redemptionToast ? (
        <TitaniumRedemptionToast
          key={redemptionToast.id}
          points={redemptionToast.points}
          onDismiss={() =>
            setRedemptionToast((current) =>
              current?.id === redemptionToast.id ? null : current,
            )
          }
        />
      ) : null}
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Icon icon={ArrowLeft} size={22} />
        </Pressable>
        <Text style={styles.headerTitle}>Titanium Points</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Icon color={colors.white} icon={Sparkles} size={23} />
          </View>
          <Text style={styles.heroBalance}>
            {balance === null ? '—' : balance}
          </Text>
          <Text style={styles.eyebrow}>RAVERO REWARDS</Text>
          <Text style={styles.title}>Titanium Points</Text>
          <Text style={styles.heroCopy}>
            Use your Titanium Points balance toward eligible rides.
          </Text>
        </View>
        <View style={styles.balanceCard}>
          <View style={styles.balanceIcon}>
            <Icon icon={Award} size={21} />
          </View>
          <View style={styles.balanceCopy}>
            <Text style={styles.balanceLabel}>AVAILABLE BALANCE</Text>
            <Text style={styles.balanceValue}>
              {balance === null ? 'Loading…' : `${balance} Ti points`}
            </Text>
          </View>
        </View>
        <Text style={styles.note}>
          1 Ti point is worth ₹0.50 when applied to a ride.
        </Text>
        <View style={styles.fareCard}>
          <Text style={styles.fareHeading}>Booking fare</Text>
          {fareLoading ? (
            <Text style={styles.fareMessage}>Calculating the latest fare…</Text>
          ) : fareEstimate ? (
            <>
              <View style={styles.fareRow}>
                <Text style={styles.fareLabel}>Fare before discount</Text>
                <Text style={styles.fareValue}>
                  ₹{(fareEstimate.totalAmount + (fareEstimate.titaniumDiscountAmount ?? 0)).toFixed(2)}
                </Text>
              </View>
              {fareEstimate.titaniumDiscountAmount ? (
                <View style={styles.fareRow}>
                  <Text style={styles.fareLabel}>Titanium Points discount</Text>
                  <Text style={styles.fareDiscount}>
                    −₹{fareEstimate.titaniumDiscountAmount.toFixed(2)}
                  </Text>
                </View>
              ) : null}
              <View style={[styles.fareRow, styles.fareTotalRow]}>
                <Text style={styles.fareTotalLabel}>Revised payable fare</Text>
                <Text style={styles.fareTotalValue}>₹{fareEstimate.totalAmount.toFixed(2)}</Text>
              </View>
            </>
          ) : (
            <Text accessibilityRole={fareError ? 'alert' : undefined} style={styles.fareMessage}>
              {fareError ?? 'Select a pickup and destination to preview your revised fare.'}
            </Text>
          )}
        </View>
        <TitaniumRedemptionControls
          availablePoints={balance}
          balanceError={balanceError}
          appliedPoints={appliedPoints}
          variant="wallet"
          onConfirm={confirmRedemption}
          onCancel={() => router.back()}
          onRemove={() => {
            setTitaniumPointsForServiceType(selectedServiceTypeCode, 0);
            setRedemptionToast(null);
          }}
        />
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
  headerTitle: {
    color: colors.black,
    fontSize: 20,
    fontWeight: '700',
  },
  content: {
    padding: spacing.lg,
  },
  hero: {
    minHeight: 220,
    justifyContent: 'flex-end',
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.black,
  },
  heroIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xl,
    borderWidth: 1,
    borderColor: '#666666',
    borderRadius: 22,
  },
  heroBalance: {
    marginBottom: spacing.sm,
    color: colors.white,
    fontSize: 36,
    fontWeight: '700',
  },
  eyebrow: {
    color: '#C9C9C9',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  title: {
    marginTop: spacing.sm,
    color: colors.white,
    fontSize: 27,
    fontWeight: '700',
  },
  heroCopy: {
    marginTop: spacing.sm,
    color: '#D5D5D5',
    fontSize: 13,
    lineHeight: 19,
  },
  balanceCard: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  balanceIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: colors.greyLight,
  },
  balanceCopy: {
    flex: 1,
  },
  balanceLabel: {
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  balanceValue: {
    marginTop: 4,
    color: colors.black,
    fontSize: 15,
    fontWeight: '700',
  },
  note: {
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  fareCard: {
    gap: spacing.sm,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  fareHeading: {
    color: colors.black,
    fontSize: 15,
    fontWeight: '700',
  },
  fareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  fareLabel: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 12,
  },
  fareValue: {
    color: colors.black,
    fontSize: 12,
    fontWeight: '600',
  },
  fareDiscount: {
    color: colors.black,
    fontSize: 12,
    fontWeight: '600',
  },
  fareTotalRow: {
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  fareTotalLabel: {
    flex: 1,
    color: colors.black,
    fontSize: 13,
    fontWeight: '700',
  },
  fareTotalValue: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '700',
  },
  fareMessage: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
});
