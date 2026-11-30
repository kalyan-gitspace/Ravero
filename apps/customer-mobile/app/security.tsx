import { CheckCircle2, Lock, ShieldCheck, Smartphone } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { useCustomerAuth } from '../components/auth/AuthProvider';

export default function SecurityScreen() {
  const { customer } = useCustomerAuth();

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <PageHeader subtitle="Account protection & session privacy" title="Security" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.statusCard}>
          <View style={styles.statusHeader}>
            <Icon color={colors.black} icon={ShieldCheck} size={24} />
            <Text style={styles.statusTitle}>Account Security Status</Text>
          </View>
          <View style={styles.statusRow}>
            <Icon color={colors.black} icon={CheckCircle2} size={18} />
            <Text style={styles.statusText}>
              Phone verification: {customer?.isPhoneVerified ? 'Active & Verified' : 'Unverified'}
            </Text>
          </View>
          <View style={styles.statusRow}>
            <Icon color={colors.black} icon={CheckCircle2} size={18} />
            <Text style={styles.statusText}>Session encryption: End-to-end token signed</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Active Devices</Text>
        <View style={styles.deviceCard}>
          <Icon color={colors.black} icon={Smartphone} size={22} />
          <View style={styles.deviceCopy}>
            <Text style={styles.deviceTitle}>Current Device</Text>
            <Text style={styles.deviceSubtitle}>Registered Mobile: {customer?.phone}</Text>
          </View>
          <View style={styles.currentBadge}>
            <Text style={styles.currentBadgeText}>Active</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Security Settings</Text>
        <View style={styles.settingCard}>
          <Icon color={colors.textSecondary} icon={Lock} size={20} />
          <View style={styles.settingCopy}>
            <Text style={styles.settingTitle}>Two-Factor Authentication (OTP)</Text>
            <Text style={styles.settingSubtitle}>
              Every login and phone number update enforces secure SMS OTP verification.
            </Text>
          </View>
        </View>

        <View style={styles.banner}>
          <Text style={styles.bannerText}>
            Development notice: Multi-device session revocation and biometric authentication will be enabled in a future release.
          </Text>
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
  statusCard: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.greyLight,
    gap: spacing.sm,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  statusTitle: {
    color: colors.black,
    fontSize: 15,
    fontWeight: '700',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statusText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  sectionTitle: {
    color: colors.black,
    fontSize: 16,
    fontWeight: '700',
  },
  deviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  deviceCopy: {
    flex: 1,
  },
  deviceTitle: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '600',
  },
  deviceSubtitle: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 12,
  },
  currentBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.black,
  },
  currentBadgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '700',
  },
  settingCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  settingCopy: {
    flex: 1,
  },
  settingTitle: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '600',
  },
  settingSubtitle: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  banner: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.greyLight,
  },
  bannerText: {
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
  },
});
