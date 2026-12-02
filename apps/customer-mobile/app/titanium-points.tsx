import { ArrowLeft, Award, Sparkles } from 'lucide-react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { useBookingSelection } from '../components/booking/BookingSelectionContext';
import { useTitaniumBalance } from '../components/titanium/TitaniumBalanceContext';
import { TitaniumRedemptionControls } from '../components/titanium/TitaniumRedemptionControls';

export default function TitaniumPointsScreen() {
  const router = useRouter();
  const { balance, refreshBalance } = useTitaniumBalance();
  const {
    selectedServiceTypeCode,
    titaniumPointsByServiceType,
    setTitaniumPointsForServiceType,
  } = useBookingSelection();
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const appliedPoints = titaniumPointsByServiceType[selectedServiceTypeCode] ?? 0;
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
        <TitaniumRedemptionControls
          key={`${selectedServiceTypeCode}-${appliedPoints}`}
          availablePoints={balance}
          balanceError={balanceError}
          appliedPoints={appliedPoints}
          variant="wallet"
          onConfirm={(points) => {
            setTitaniumPointsForServiceType(selectedServiceTypeCode, points);
            router.back();
          }}
          onCancel={() => router.back()}
          onRemove={() => {
            setTitaniumPointsForServiceType(selectedServiceTypeCode, 0);
            router.back();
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
});
