import { CarFront, Clock3, Package, Truck } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { Icon } from '../../components/Icon';

const categories = [
  { title: 'Auto', detail: 'Three-wheeler rides', icon: Truck },
  { title: 'Cab', detail: 'Four-wheeler rides', icon: CarFront },
  { title: 'Rentals', detail: 'Tariff setup pending', icon: Clock3 },
  { title: 'Package', detail: 'Tariff setup pending', icon: Package },
  { title: 'Schedule', detail: 'Choose a future ride time', icon: Clock3 },
  { title: 'Transport', detail: 'Tariff setup pending', icon: Truck },
  { title: 'Machinery', detail: 'Tariff setup pending', icon: Truck },
  { title: 'Outstation', detail: 'Tariff setup pending', icon: CarFront },
] as const;

export default function CategoriesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: 112 + insets.bottom }]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title}>Categories</Text>
      <Text style={styles.description}>Explore ride types available in the RAVERO preview.</Text>
      {categories.map((category) => (
        <Pressable
          accessibilityRole="button"
          key={category.title}
          onPress={() =>
            router.push({
              pathname: '/(tabs)',
              params: { category: category.title },
            })
          }
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
          <View style={styles.icon}>
            <Icon icon={category.icon} size={22} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.name}>{category.title}</Text>
            <Text style={styles.detail}>{category.detail}</Text>
          </View>
        </Pressable>
      ))}
      <Text style={styles.note}>Availability and eligibility are subject to confirmation.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    padding: spacing.lg,
    paddingTop: spacing.xl,
  },
  title: {
    color: colors.black,
    fontSize: 26,
    fontWeight: '700',
  },
  description: {
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
  },
  card: {
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  pressed: {
    opacity: 0.72,
  },
  icon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: colors.greyLight,
  },
  copy: {
    flex: 1,
  },
  name: {
    color: colors.black,
    fontSize: 15,
    fontWeight: '600',
  },
  detail: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 12,
  },
  note: {
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
});
