import { Bot, HelpCircle, Mail, MessageSquare, PhoneCall } from 'lucide-react-native';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';

const faqs = [
  {
    q: 'How does RAVERO work?',
    a: 'RAVERO helps customers book auto-rickshaw and cab rides by selecting pickup and destination locations, choosing an available vehicle category and viewing the fare before booking.',
  },
  {
    q: 'How do I change my registered phone number?',
    a: 'Go to your Profile, tap the edit icon on your profile card, enter the new mobile number and complete OTP verification.',
  },
  {
    q: 'How are fares calculated?',
    a: 'Fares are calculated based on approved vehicle category tariffs and road distance provided by Google Routes.',
  },
  {
    q: 'What should I do if I leave an item in a ride?',
    a: 'Contact RAVERO support immediately with your booking reference ID shown in your Bookings history.',
  },
];

export default function HelpScreen() {
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <PageHeader subtitle="Customer support & FAQs" title="Help & Support" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.contactGrid}>
          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL('mailto:support@ravero.in')}
            style={styles.contactCard}
          >
            <Icon color={colors.black} icon={Mail} size={22} />
            <Text style={styles.contactTitle}>Email us</Text>
            <Text style={styles.contactValue}>support@ravero.in</Text>
          </Pressable>
          <View style={[styles.contactCard, styles.disabledCard]}>
            <Icon color={colors.textSecondary} icon={PhoneCall} size={22} />
            <Text style={styles.contactTitle}>Call support</Text>
            <Text style={styles.comingSoon}>Coming Soon</Text>
          </View>
          <View style={[styles.contactCard, styles.disabledCard]}>
            <Icon color={colors.textSecondary} icon={MessageSquare} size={22} />
            <Text style={styles.contactTitle}>Chat support</Text>
            <Text style={styles.comingSoon}>Coming Soon</Text>
          </View>
          <View style={[styles.contactCard, styles.disabledCard]}>
            <Icon color={colors.textSecondary} icon={Bot} size={22} />
            <Text style={styles.contactTitle}>AI support</Text>
            <Text style={styles.comingSoon}>Coming Soon</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Frequently Asked Questions</Text>
        <View style={styles.faqList}>
          {faqs.map((faq, index) => (
            <View key={index} style={styles.faqCard}>
              <View style={styles.faqHeader}>
                <Icon color={colors.textSecondary} icon={HelpCircle} size={18} />
                <Text style={styles.faqQuestion}>{faq.q}</Text>
              </View>
              <Text style={styles.faqAnswer}>{faq.a}</Text>
            </View>
          ))}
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
  contactGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  contactCard: {
    width: '47%',
    minHeight: 96,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.greyLight,
    alignItems: 'center',
    gap: spacing.xs,
  },
  disabledCard: {
    opacity: 0.62,
  },
  comingSoon: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
  },
  contactTitle: {
    marginTop: spacing.xs,
    color: colors.textSecondary,
    fontSize: 12,
  },
  contactValue: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '700',
  },
  sectionTitle: {
    color: colors.black,
    fontSize: 16,
    fontWeight: '700',
  },
  faqList: {
    gap: spacing.md,
  },
  faqCard: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
  },
  faqHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  faqQuestion: {
    flex: 1,
    color: colors.black,
    fontSize: 14,
    fontWeight: '600',
  },
  faqAnswer: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    paddingLeft: 26,
  },
  placeholderBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.greyLight,
    borderRadius: radii.md,
  },
  placeholderText: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
});
