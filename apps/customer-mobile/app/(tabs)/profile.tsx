import {
  CheckCircle2,
  ChevronRight,
  CircleUserRound,
  Gift,
  HelpCircle,
  Inbox,
  LogOut,
  Pencil,
  Settings,
  TicketCheck,
  Wallet,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../../components/Icon';
import { useCustomerAuth } from '../../components/auth/AuthProvider';
import { ApiError } from '../../src/api/client';

export default function ProfileScreen() {
  const router = useRouter();
  const { customer, getProfile, logout } = useCustomerAuth();
  const insets = useSafeAreaInsets();
  const [loggingOut, setLoggingOut] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void getProfile().catch((error: unknown) => {
      if (active) {
        setMessage(
          error instanceof ApiError
            ? error.message
            : 'Could not load your profile. Please try again.',
        );
      }
    });
    return () => {
      active = false;
    };
  }, [getProfile]);

  const signOut = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      setMessage('You are signed out on this device, but the server could not confirm revocation.');
    } finally {
      setLoggingOut(false);
    }
  };

  const confirmLogout = () => {
    setLogoutConfirmOpen(true);
  };

  return (
    <View style={styles.screen}>
      <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: 112 + insets.bottom }]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title}>Your profile</Text>

      {/* Profile Summary Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Icon color={colors.black} icon={CircleUserRound} size={32} />
        </View>
        <View style={styles.profileCopy}>
          <Text numberOfLines={1} style={styles.name}>
            {customer?.fullName || 'RAVERO customer'}
          </Text>
          <Text style={styles.phone}>{customer?.phone || 'No phone registered'}</Text>
          <View style={styles.verificationBadge}>
            <Icon
              color={customer?.isPhoneVerified ? '#008000' : colors.textSecondary}
              icon={CheckCircle2}
              size={13}
            />
            <Text
              style={[
                styles.verificationText,
                customer?.isPhoneVerified && styles.verificationTextVerified,
              ]}
            >
              {customer?.isPhoneVerified ? 'Mobile number verified' : 'Mobile number not verified'}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityHint="Opens edit profile screen"
          accessibilityLabel="Edit profile"
          accessibilityRole="button"
          onPress={() => router.push('/edit-profile')}
          style={({ pressed }) => [styles.editButton, pressed && styles.pressed]}
        >
          <Icon color={colors.black} icon={Pencil} size={18} />
        </Pressable>
      </View>

      {message ? <Text style={styles.messageText}>{message}</Text> : null}

      {/* 2 × 2 Quick-Access Buttons */}
      <Text style={styles.sectionHeading}>Quick access</Text>
      <View style={styles.quickGrid}>
        <Pressable
          accessibilityHint="View wallet balance and history"
          accessibilityLabel="E-wallet"
          accessibilityRole="button"
          onPress={() => router.push('/wallet')}
          style={({ pressed }) => [styles.quickButton, pressed && styles.pressed]}
        >
          <View style={styles.quickIconWrap}>
            <Icon color={colors.black} icon={Wallet} size={22} />
          </View>
          <Text style={styles.quickButtonTitle}>E-wallet</Text>
          <Text style={styles.quickButtonSubtitle}>Balance & transactions</Text>
        </Pressable>

        <Pressable
          accessibilityHint="Customer support and FAQs"
          accessibilityLabel="Help"
          accessibilityRole="button"
          onPress={() => router.push('/help')}
          style={({ pressed }) => [styles.quickButton, pressed && styles.pressed]}
        >
          <View style={styles.quickIconWrap}>
            <Icon color={colors.black} icon={HelpCircle} size={22} />
          </View>
          <Text style={styles.quickButtonTitle}>Help</Text>
          <Text style={styles.quickButtonSubtitle}>Support & FAQs</Text>
        </Pressable>

        <Pressable
          accessibilityHint="Customer notifications and messages"
          accessibilityLabel="Inbox"
          accessibilityRole="button"
          onPress={() => router.push('/notifications')}
          style={({ pressed }) => [styles.quickButton, pressed && styles.pressed]}
        >
          <View style={styles.quickIconWrap}>
            <Icon color={colors.black} icon={Inbox} size={22} />
          </View>
          <Text style={styles.quickButtonTitle}>Inbox</Text>
          <Text style={styles.quickButtonSubtitle}>Notifications & alerts</Text>
        </Pressable>

        <View
          accessibilityRole="button"
          accessibilityState={{ disabled: true }}
          style={[styles.quickButton, styles.disabledQuickButton]}
        >
          <View style={styles.quickIconWrap}>
            <Icon color={colors.textSecondary} icon={TicketCheck} size={22} />
          </View>
          <Text style={styles.quickButtonTitle}>E-vouchers</Text>
          <Text style={styles.quickButtonSubtitle}>Buy E-vouchers & coupons</Text>
          <Text style={styles.comingSoon}>Coming Soon</Text>
        </View>
      </View>

      {/* Additional Profile Options */}
      <Text style={styles.sectionHeading}>More options</Text>
      <View style={styles.optionsList}>
        <Pressable
          accessibilityHint="Open app settings"
          accessibilityLabel="Settings"
          accessibilityRole="button"
          onPress={() => router.push('/settings')}
          style={({ pressed }) => [styles.optionRow, pressed && styles.pressed]}
        >
          <View style={styles.optionIconWrap}>
            <Icon color={colors.black} icon={Settings} size={19} />
          </View>
          <Text style={styles.optionText}>Settings</Text>
          <Icon color={colors.textSecondary} icon={ChevronRight} size={18} />
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          accessibilityHint="Refer friends to RAVERO"
          accessibilityLabel="Refer Friends"
          accessibilityRole="button"
          onPress={() => router.push('/refer')}
          style={({ pressed }) => [styles.optionRow, pressed && styles.pressed]}
        >
          <View style={styles.optionIconWrap}>
            <Icon color={colors.black} icon={Gift} size={19} />
          </View>
          <Text style={styles.optionText}>Refer Friends</Text>
          <Icon color={colors.textSecondary} icon={ChevronRight} size={18} />
        </Pressable>

      </View>

      {/* Logout Button */}
      <Pressable
        accessibilityLabel="Log out"
        accessibilityRole="button"
        disabled={loggingOut}
        onPress={confirmLogout}
        style={({ pressed }) => [
          styles.logoutButton,
          loggingOut && styles.disabled,
          pressed && styles.pressed,
        ]}
      >
        <Icon color={colors.white} icon={LogOut} size={18} />
        <Text style={styles.logoutText}>{loggingOut ? 'Signing out…' : 'Log out'}</Text>
      </Pressable>
    </ScrollView>
      <Modal
        transparent
        animationType="fade"
        visible={logoutConfirmOpen}
        onRequestClose={() => setLogoutConfirmOpen(false)}
      >
        <View style={styles.logoutModalBackdrop}>
          <View style={styles.logoutModal}>
            <Text style={styles.logoutModalTitle}>Are you sure you want to logout?</Text>
            <View style={styles.logoutModalActions}>
              <Pressable
                onPress={() => setLogoutConfirmOpen(false)}
                style={styles.logoutStayButton}
              >
                <Text style={styles.logoutStayText}>No, stay in</Text>
              </Pressable>
              <Pressable
                disabled={loggingOut}
                onPress={() => {
                  setLogoutConfirmOpen(false);
                  void signOut();
                }}
                style={styles.logoutConfirmButton}
              >
                <Text style={styles.logoutConfirmText}>Yes, Logout</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
  },
  avatar: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
    backgroundColor: colors.greyLight,
  },
  profileCopy: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    color: colors.black,
    fontSize: 16,
    fontWeight: '700',
  },
  phone: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 13,
  },
  verificationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  verificationText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '500',
  },
  verificationTextVerified: {
    color: '#008000',
    fontWeight: '600',
  },
  editButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.greyLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.xs,
  },
  sectionHeading: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    color: colors.black,
    fontSize: 15,
    fontWeight: '700',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  quickButton: {
    width: '48%',
    flexGrow: 1,
    minHeight: 104,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    justifyContent: 'space-between',
  },
  quickIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.greyLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  quickButtonTitle: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '700',
  },
  quickButtonSubtitle: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 15,
  },
  disabledQuickButton: {
    backgroundColor: colors.greyLight,
    opacity: 0.72,
  },
  comingSoon: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
  },
  optionsList: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.md,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  optionIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.greyLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: {
    flex: 1,
    color: colors.black,
    fontSize: 14,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  logoutButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xl,
    borderWidth: 0,
    borderRadius: radii.md,
    backgroundColor: '#B42318',
  },
  logoutText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  messageText: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 12,
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.7,
  },
  logoutModalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  logoutModal: {
    width: '100%',
    maxWidth: 360,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
  },
  logoutModalTitle: {
    color: colors.black,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  logoutModalActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  logoutStayButton: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: '#258A36',
  },
  logoutStayText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  logoutConfirmButton: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: '#B42318',
  },
  logoutConfirmText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
});
