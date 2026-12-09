import { Wallet } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';

export default function WalletScreen() {
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <PageHeader subtitle="Digital wallet & balance" title="E-wallet" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Icon color={colors.black} icon={Wallet} size={28} />
          </View>
          <Text style={styles.balanceLabel}>Available balance</Text>
          <Text style={styles.balanceValue}>₹ 0.00</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: true }}
            disabled
            style={styles.addCashButton}
          >
            <Text style={styles.addCashText}>Add Cash</Text>
            <Text style={styles.comingSoon}>Coming Soon</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionTitle}>Recent transactions</Text>
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>No wallet transactions recorded yet.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.white,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  card: {
    alignItems: 'center',
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.greyLight,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  balanceLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  balanceValue: {
    marginTop: spacing.xs,
    color: colors.black,
    fontSize: 32,
    fontWeight: '700',
  },
  addCashButton: {
    width: '72%',
    minHeight: 44,
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: '#D7D7D7',
  },
  addCashText: {
    color: '#777777',
    fontSize: 13,
    fontWeight: '600',
  },
  comingSoon: {
    color: '#777777',
    fontSize: 10,
    fontWeight: '700',
  },
  sectionTitle: {
    color: colors.black,
    fontSize: 16,
    fontWeight: '700',
  },
  emptyState: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
});
