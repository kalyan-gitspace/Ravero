import { AlertTriangle, Download, Trash2 } from 'lucide-react-native';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { useCustomerAuth } from '../components/auth/AuthProvider';

export default function AccountManagementScreen() {
  const { customer, logout } = useCustomerAuth();

  const handleDownloadData = () => {
    Alert.alert(
      'Export Data Request',
      'Your booking history and account details export request has been logged. In the production release, an export archive will be generated and emailed.',
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'Are you sure you want to request account deletion? In accordance with data privacy guidelines, active requests will be processed by RAVERO compliance.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Request Deletion',
          style: 'destructive',
          onPress: () => {
            void logout();
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <PageHeader subtitle="Manage account data & privacy" title="Account Management" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Account Overview</Text>
          <Text style={styles.infoText}>Registered: {customer?.phone}</Text>
          <Text style={styles.infoText}>Customer ID: {customer?.id}</Text>
          <Text style={styles.infoText}>Status: {customer?.status}</Text>
        </View>

        <Text style={styles.sectionTitle}>Data & Privacy Actions</Text>
        <View style={styles.card}>
          <Pressable onPress={handleDownloadData} style={styles.actionRow}>
            <View style={styles.iconWrap}>
              <Icon color={colors.black} icon={Download} size={18} />
            </View>
            <View style={styles.actionCopy}>
              <Text style={styles.actionTitle}>Download personal data</Text>
              <Text style={styles.actionSubtitle}>Export your profile information and booking logs</Text>
            </View>
          </Pressable>

          <View style={styles.divider} />

          <Pressable onPress={handleDeleteAccount} style={styles.actionRow}>
            <View style={[styles.iconWrap, styles.iconWrapDanger]}>
              <Icon color="#B00020" icon={Trash2} size={18} />
            </View>
            <View style={styles.actionCopy}>
              <Text style={[styles.actionTitle, styles.dangerText]}>Delete account</Text>
              <Text style={styles.actionSubtitle}>Permanently remove profile data and saved places</Text>
            </View>
          </Pressable>
        </View>

        <View style={styles.warningBox}>
          <Icon color={colors.textSecondary} icon={AlertTriangle} size={20} />
          <Text style={styles.warningText}>
            Development placeholder: Formal account deletion queues and GDPR/DPDP export downloads will be connected in compliance with Indian DPDP regulations.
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
  infoCard: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.greyLight,
    gap: 4,
  },
  infoTitle: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  infoText: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  sectionTitle: {
    color: colors.black,
    fontSize: 16,
    fontWeight: '700',
  },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.md,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.greyLight,
  },
  iconWrapDanger: {
    backgroundColor: '#FDECEC',
  },
  actionCopy: {
    flex: 1,
  },
  actionTitle: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '600',
  },
  actionSubtitle: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 12,
  },
  dangerText: {
    color: '#B00020',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.greyLight,
    borderRadius: radii.md,
  },
  warningText: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
});
