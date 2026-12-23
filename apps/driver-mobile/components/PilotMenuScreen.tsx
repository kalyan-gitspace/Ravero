import {
  CarFront,
  Check,
  ChevronRight,
  CircleHelp,
  CircleUserRound,
  LogOut,
  Pencil,
  Settings,
  ShieldCheck,
} from 'lucide-react-native';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { DriverProfile } from '../src/api/types';

interface PilotMenuScreenProps {
  profile: DriverProfile | null;
  photoUri: string | null;
  signingOut: boolean;
  onSelectPhoto: () => void;
  onVerifyAccount: () => void;
  onEditProfile: () => void;
  onVehicles: () => void;
  onSettings: () => void;
  onSignOut: () => void;
}

export function PilotMenuScreen({
  profile,
  photoUri,
  signingOut,
  onSelectPhoto,
  onVerifyAccount,
  onEditProfile,
  onVehicles,
  onSettings,
  onSignOut,
}: PilotMenuScreenProps) {
  const isVerified = ['APPROVED', 'VERIFIED'].includes(profile?.verificationStatus ?? '');
  const rows = [
    { label: 'Verify account', icon: ShieldCheck, onPress: onVerifyAccount },
    { label: 'Edit profile', icon: Pencil, onPress: onEditProfile },
    { label: 'Vehicles', icon: CarFront, onPress: onVehicles },
    { label: 'Settings', icon: Settings, onPress: onSettings },
    { label: 'Help', icon: CircleHelp, disabled: true, detail: 'Coming soon' },
    { label: signingOut ? 'Signing out…' : 'Sign out', icon: LogOut, onPress: onSignOut, danger: true },
  ] as const;

  return (
    <View style={styles.container}>
      <View style={styles.accountCard}>
        <View style={styles.accountCopy}>
          <Text numberOfLines={1} style={styles.name}>{profile?.fullName || 'Pilot account'}</Text>
          <Text style={styles.phone}>{profile?.phone || 'Mobile number unavailable'}</Text>
          <View style={[styles.statusBadge, isVerified ? styles.verifiedBadge : styles.pendingBadge]}>
            {isVerified ? <Check color="#236B45" size={13} strokeWidth={3} /> : null}
            <Text style={[styles.statusText, isVerified ? styles.verifiedText : styles.pendingText]}>
              {isVerified ? 'Verified' : 'Pending'}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityLabel="Change profile photograph"
          accessibilityRole="button"
          onPress={onSelectPhoto}
          style={styles.avatar}
        >
          {photoUri ? (
            <Image source={{ uri: photoUri }} resizeMode="cover" style={styles.avatarImage} />
          ) : (
            <CircleUserRound color="#111111" size={32} strokeWidth={1.6} />
          )}
        </Pressable>
      </View>

      <View style={styles.menuList}>
        {rows.map((row, index) => {
          const Icon = row.icon;
          return (
            <Pressable
              key={row.label}
              accessibilityLabel={row.label}
              accessibilityRole="button"
              accessibilityState={{ disabled: 'disabled' in row && row.disabled }}
              disabled={'disabled' in row && row.disabled}
              onPress={'onPress' in row ? row.onPress : undefined}
              style={({ pressed }) => [
                styles.menuRow,
                index < rows.length - 1 && styles.menuRowDivider,
                'disabled' in row && row.disabled && styles.disabledRow,
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.rowIconWrap, 'danger' in row && row.danger && styles.dangerIconWrap]}>
                <Icon color={'danger' in row && row.danger ? '#A6332A' : '#151515'} size={19} strokeWidth={1.9} />
              </View>
              <Text style={[styles.rowLabel, 'danger' in row && row.danger && styles.dangerText]}>
                {row.label}
              </Text>
              {'detail' in row && row.detail ? (
                <Text style={styles.comingSoon}>{row.detail}</Text>
              ) : null}
              {!('disabled' in row && row.disabled) && !('danger' in row && row.danger) ? (
                <ChevronRight color="#777777" size={19} />
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 18 },
  accountCard: {
    minHeight: 112,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E6DE',
    backgroundColor: '#FFFFFF',
  },
  accountCopy: { flex: 1, minWidth: 0 },
  name: { color: '#10120E', fontSize: 17, fontWeight: '800' },
  phone: { marginTop: 5, color: '#687064', fontSize: 13 },
  statusBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 9,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  verifiedBadge: { backgroundColor: '#E8F4EB' },
  pendingBadge: { backgroundColor: '#F3F0E7' },
  statusText: { fontSize: 11, fontWeight: '800' },
  verifiedText: { color: '#236B45' },
  pendingText: { color: '#80621E' },
  avatar: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E6DE',
    backgroundColor: '#F2F3F0',
  },
  avatarImage: { width: '100%', height: '100%' },
  menuList: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E6DE',
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
  },
  menuRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12 },
  menuRowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#DDE1D9' },
  rowIconWrap: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: '#F0F1EE',
  },
  rowLabel: { flex: 1, color: '#10120E', fontSize: 14, fontWeight: '700' },
  comingSoon: { color: '#8B8D89', fontSize: 11, fontWeight: '600' },
  disabledRow: { opacity: 0.48 },
  dangerIconWrap: { backgroundColor: '#FCEBE8' },
  dangerText: { color: '#A6332A' },
  pressed: { opacity: 0.68 },
});
