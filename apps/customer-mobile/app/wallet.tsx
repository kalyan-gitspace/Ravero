import { Wallet, AlertCircle } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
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
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Pilot Stage · Cash Only</Text>
          </View>
        </View>

        <View style={styles.noticeBox}>
          <Icon color={colors.textSecondary} icon={AlertCircle} size={20} />
          <View style={styles.noticeCopy}>
            <Text style={styles.noticeTitle}>Development placeholder</Text>
            <Text style={styles.noticeText}>
              RAVERO E-wallet is currently in development. In-app digital wallet transactions and top-ups
              will be activated in a subsequent production release. All pilot bookings are settled via cash.
            </Text>
          </View>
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
  badge: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.black,
  },
  badgeText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '600',
  },
  noticeBox: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.white,
  },
  noticeCopy: {
    flex: 1,
  },
  noticeTitle: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 4,
  },
  noticeText: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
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
