import { Bell, Globe, MapPin } from 'lucide-react-native';
import { useState } from 'react';
import * as Location from 'expo-location';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { useCustomerAuth } from '../components/auth/AuthProvider';

export default function SettingsScreen() {
  const { customer, updateProfile } = useCustomerAuth();
  const [notifications, setNotifications] = useState(true);
  const [locationServices, setLocationServices] = useState(
    customer?.preciseLocationEnabled ?? false,
  );
  const [language, setLanguage] = useState<'English' | 'Hindi' | 'Telugu'>(
    customer?.preferredLanguage === 'hi'
      ? 'Hindi'
      : customer?.preferredLanguage === 'te'
        ? 'Telugu'
        : 'English',
  );
  const [languageOpen, setLanguageOpen] = useState(false);


  const setPreciseLocation = async (enabled: boolean) => {
    if (!enabled) {
      setLocationServices(false);
      void updateProfile({ preciseLocationEnabled: false }).catch(() => undefined);
      return;
    }
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      setLocationServices(false);
      void updateProfile({ preciseLocationEnabled: false }).catch(() => undefined);
      Alert.alert(
        'Enable Precise Location',
        permission.canAskAgain
          ? 'Location access is needed for accurate pickup points. You can continue using manual search.'
          : 'Location access is disabled. Enable RAVERO location access in device settings.',
      );
      return;
    }
    setLocationServices(true);
    void updateProfile({ preciseLocationEnabled: true }).catch(() => undefined);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <PageHeader subtitle="App preferences & notifications" title="Settings" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Preferences</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Icon color={colors.black} icon={Bell} size={20} />
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Ride Notifications</Text>
              <Text style={styles.rowSubtitle}>Receive driver arrival and ride status alerts</Text>
            </View>
            <Switch
              thumbColor={colors.white}
              trackColor={{ false: colors.border, true: colors.black }}
              value={notifications}
              onValueChange={setNotifications}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.row}>
            <Icon color={colors.black} icon={MapPin} size={20} />
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Precise Location</Text>
              <Text style={styles.rowSubtitle}>Improve pickup accuracy using device GPS</Text>
            </View>
            <Switch
              thumbColor={colors.white}
              trackColor={{ false: colors.border, true: colors.black }}
              value={locationServices}
              onValueChange={(enabled) => void setPreciseLocation(enabled)}
            />
          </View>

          <View style={styles.divider} />

          <Pressable accessibilityRole="button" onPress={() => setLanguageOpen(true)} style={styles.row}>
            <Icon color={colors.textSecondary} icon={Globe} size={20} />
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Language</Text>
              <Text style={styles.rowSubtitle}>{language}</Text>
            </View>
          </Pressable>
        </View>
        <Text style={styles.versionText}>RAVERO Customer v0.1.0</Text>
      </ScrollView>
      <Modal
        transparent
        visible={languageOpen}
        animationType="fade"
        onRequestClose={() => setLanguageOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setLanguageOpen(false)}>
          <Pressable style={styles.languageCard} onPress={() => undefined}>
            <Text style={styles.languageTitle}>Choose language</Text>
            {(['English', 'Hindi', 'Telugu'] as const).map((option) => (
              <Pressable
                key={option}
                onPress={() => {
                  setLanguage(option);
                  void updateProfile({
                    preferredLanguage: option === 'Hindi' ? 'hi' : option === 'Telugu' ? 'te' : 'en',
                  }).catch(() => undefined);
                  setLanguageOpen(false);
                }}
                style={styles.languageOption}
              >
                <Text style={styles.languageText}>{option}</Text>
                {language === option ? <Text style={styles.selectedText}>Selected</Text> : null}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  rowCopy: {
    flex: 1,
  },
  rowTitle: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '600',
  },
  rowSubtitle: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  versionText: {
    textAlign: 'center',
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: spacing.md,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  languageCard: {
    padding: spacing.lg,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    backgroundColor: colors.white,
  },
  languageTitle: {
    marginBottom: spacing.md,
    color: colors.black,
    fontSize: 18,
    fontWeight: '700',
  },
  languageOption: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  languageText: {
    color: colors.black,
    fontSize: 15,
  },
  selectedText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
});
