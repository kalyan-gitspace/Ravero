import { Bell, Globe, MapPin, Moon } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';

export default function SettingsScreen() {
  const [notifications, setNotifications] = useState(true);
  const [locationServices, setLocationServices] = useState(true);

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
              onValueChange={setLocationServices}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.row}>
            <Icon color={colors.textSecondary} icon={Globe} size={20} />
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Language</Text>
              <Text style={styles.rowSubtitle}>English (India)</Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.row}>
            <Icon color={colors.textSecondary} icon={Moon} size={20} />
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Theme</Text>
              <Text style={styles.rowSubtitle}>Light (RAVERO Classic)</Text>
            </View>
          </View>
        </View>

        <Text style={styles.versionText}>RAVERO Customer v0.1.0 · Hyderabad Pilot</Text>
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
});
