import { ArrowLeft, Banknote, Check, QrCode } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../components/Icon';
import { useBookingSelection } from '../components/booking/BookingSelectionContext';

export default function PaymentScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ returnTo?: string }>();
  const { paymentMethod, setPaymentMethod } = useBookingSelection();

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
        <Text style={styles.title}>Payment method</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.subtitle}>Choose how you would like to pay for this ride.</Text>
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ selected: paymentMethod === 'CASH' }}
          onPress={() => {
            setPaymentMethod('CASH');
            if (params.returnTo === 'ride-selection') router.back();
          }}
          style={[styles.methodCard, paymentMethod === 'CASH' && styles.methodSelected]}
        >
          <View style={styles.methodIcon}>
            <Icon icon={Banknote} size={22} />
          </View>
          <View style={styles.methodCopy}>
            <Text style={styles.methodTitle}>Cash</Text>
            <Text style={styles.methodDetail}>Pay the driver after the ride.</Text>
          </View>
          <View style={[styles.radio, paymentMethod === 'CASH' && styles.radioSelected]}>
            {paymentMethod === 'CASH' ? <Icon color={colors.white} icon={Check} size={12} /> : null}
          </View>
        </Pressable>
        <View accessibilityState={{ disabled: true }} style={styles.methodCard}>
          <View style={styles.methodIcon}>
            <Icon color={colors.textSecondary} icon={QrCode} size={22} />
          </View>
          <View style={styles.methodCopy}>
            <Text style={styles.methodTitle}>QR payment</Text>
            <Text style={styles.methodDetail}>Coming soon · online payments are not connected.</Text>
          </View>
          <Text style={styles.soon}>SOON</Text>
        </View>
        <Text style={styles.notice}>
          Only cash is currently supported by the booking service. No payment is collected in this preview.
        </Text>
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
  title: {
    color: colors.black,
    fontSize: 20,
    fontWeight: '700',
  },
  content: {
    padding: spacing.lg,
  },
  subtitle: {
    marginBottom: spacing.lg,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  methodCard: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  methodSelected: {
    borderColor: colors.black,
    backgroundColor: '#FAFAFA',
  },
  methodIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: colors.greyLight,
  },
  methodCopy: {
    flex: 1,
  },
  methodTitle: {
    color: colors.black,
    fontSize: 14,
    fontWeight: '700',
  },
  methodDetail: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
  radio: {
    width: 19,
    height: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BDBDBD',
    borderRadius: 10,
  },
  radioSelected: {
    borderColor: colors.black,
    backgroundColor: colors.black,
  },
  soon: {
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '700',
  },
  notice: {
    marginTop: spacing.md,
    color: colors.textSecondary,
    textAlign: 'center',
    fontSize: 11,
    lineHeight: 17,
  },
});
