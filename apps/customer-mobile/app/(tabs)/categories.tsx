import * as Location from 'expo-location';
import { ArrowDownUp, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radii, spacing } from '@ravero/design-tokens';
import { useBookingSelection } from '../../components/booking/BookingSelectionContext';
import { useLocationSelection } from '../../components/location/LocationSelectionContext';
import { Icon } from '../../components/Icon';
import { customerApi } from '../../src/api/client';
import type { SelectedLocation } from '../../src/api/types';
import { LiveLocationIcon } from '../../components/location/LiveLocationIcon';
import type { RideCategory, RideServiceTypeCode } from '../../src/booking/rideSelection';

const categories: {
  title: string;
  detail: string;
  code: RideServiceTypeCode;
  category: RideCategory;
  image: number;
}[] = [
  { title: 'Bike', detail: '₹28 first 2 km · ₹7/km to 10 km · ₹8/km to 15 km · ₹8.50/km after', code: 'BIKE', category: 'Bike', image: require('../../assets/category-bike.jpeg') },
  { title: 'Scooty', detail: '₹32 first 2 km · ₹11/km, then ₹9/km', code: 'SCOOTY', category: 'Scooty', image: require('../../assets/category-scooty.png') },
  { title: 'Auto', detail: 'Three-wheeler rides', code: 'AUTO', category: 'Auto', image: require('../../assets/category-auto.jpeg') },
  { title: 'Ravero-Eco Non AC', detail: 'Cab · Non AC', code: 'CAB_ECO_NON_AC', category: 'Cab', image: require('../../assets/category-cab.jpeg') },
  { title: 'Ravero-Eco AC', detail: 'Cab · AC', code: 'CAB_ECO_AC', category: 'Cab', image: require('../../assets/category-cab.jpeg') },
  { title: 'Premium Non AC', detail: 'Cab · Premium · Non AC', code: 'CAB_PREMIUM_NON_AC', category: 'Cab', image: require('../../assets/category-cab.jpeg') },
  { title: 'Premium AC', detail: 'Cab · Premium · AC', code: 'CAB_PREMIUM_AC', category: 'Cab', image: require('../../assets/category-cab.jpeg') },
  { title: 'Ravero-XL Non AC', detail: 'Cab · Extra space · Non AC', code: 'CAB_XL_NON_AC', category: 'Cab', image: require('../../assets/category-cab.jpeg') },
  { title: 'Ravero-XL AC', detail: 'Cab · Extra space · AC', code: 'CAB_XL_AC', category: 'Cab', image: require('../../assets/category-cab.jpeg') },
  { title: 'Schedule', detail: 'Choose a future date and time', code: 'SCHEDULE', category: 'Schedule', image: require('../../assets/category-schedule.jpeg') },
  { title: 'Engage', detail: 'Fare not configured', code: 'ENGAGE', category: 'Engage', image: require('../../assets/category-engage.png') },
  { title: 'Rentals', detail: 'Three AC Cab rental types', code: 'RENTALS', category: 'Rentals', image: require('../../assets/category-rentals.jpeg') },
  { title: 'Parcel', detail: 'Coming Soon', code: 'TRANSPORT', category: 'Parcel', image: require('../../assets/category-package.jpeg') },
  // { title: 'Transport', detail: 'Commercial transport', code: 'TRANSPORT', category: 'Transport', image: require('../../assets/category-transport.jpeg') },
  // { title: 'Machinery', detail: 'Specialised vehicle service', code: 'MACHINERY', category: 'Machinery', image: require('../../assets/category-machinery.png') },
  // { title: 'Outstation', detail: 'Intercity travel', code: 'OUTSTATION', category: 'Outstation', image: require('../../assets/category-outstation.png') },
];

export default function CategoriesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { selectServiceType, selectRentalServiceType } = useBookingSelection();
  const { pickup, drop, selectLocation, swapLocations } = useLocationSelection();
  const [viewportWidth, setViewportWidth] = useState(0);
  const [locationSheetOpen, setLocationSheetOpen] = useState(false);
  const [sheetCategoryParam, setSheetCategoryParam] = useState('Auto');
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const openLocationSearch = (target: 'pickup' | 'drop') => {
    setLocationSheetOpen(false);
    router.push({
      pathname: '/location-search',
      params: {
        target,
        category: sheetCategoryParam,
        locationContext: 'new_booking',
        returnTo: 'category-location',
      },
    });
  };

  const selectCategoryFromCard = (category: typeof categories[number]) => {
    if (category.category === 'Parcel') {
      selectServiceType(category.code);
      setLocationError('Parcel booking is Coming Soon.');
      setLocationSheetOpen(false);
      return;
    }
    if (category.category === 'Rentals') {
      selectRentalServiceType('CAB_ECO_AC');
    } else {
      selectServiceType(category.code);
    }

    if (Platform.OS !== 'web' || viewportWidth < 768) {
      router.push({
        pathname: '/location-search',
        params: {
          target: 'pickup',
          category: category.category === 'Cab' ? category.code : category.category,
          locationContext: 'new_booking',
          returnTo: 'category-location',
        },
      });
      return;
    }

    setSheetCategoryParam(category.category === 'Cab' ? category.code : category.category);
    setLocationSheetOpen(true);
  };

  const resolveCurrentLocation = async () => {
    setLocating(true);
    setLocationError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setLocationError(
          permission.canAskAgain
            ? 'Allow location access or search manually.'
            : 'Location access is disabled. Enable it in device settings or search manually.',
        );
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      let resolved: SelectedLocation;
      try {
        resolved = await customerApi.reverseGeocode(
          position.coords.latitude,
          position.coords.longitude,
        );
      } catch (error) {
        throw error instanceof Error
          ? error
          : new Error('Could not determine the address for your current location.');
      }
      selectLocation('pickup', resolved);
    } catch {
      setLocationError('Could not determine your location. Search manually instead.');
    } finally {
      setLocating(false);
    }
  };

  const continueToRoute = () => {
    if (!pickup || !drop) {
      setLocationError('Select both pickup and destination to continue.');
      return;
    }
    setLocationSheetOpen(false);
    router.push({
      pathname: '/route-preview',
      params: { category: sheetCategoryParam },
    });
  };

  return (
    <ScrollView
      onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width;
        setViewportWidth((current) => current === nextWidth ? current : nextWidth);
      }}
      contentContainerStyle={[styles.content, { paddingBottom: 112 + insets.bottom }]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title}>Categories</Text>
      <Text style={styles.description}>Explore ride types available in the RAVERO categories.</Text>
      {categories.map((category) => (
        <Pressable
          accessibilityRole="button"
          key={category.title}
          onPress={() => selectCategoryFromCard(category)}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
          <Image resizeMode="cover" source={category.image} style={styles.icon} />
          <View style={styles.copy}>
            <Text style={styles.name}>{category.title}</Text>
            <Text style={styles.detail}>{category.detail}</Text>
          </View>
        </Pressable>
      ))}
      <Text style={styles.note}>Availability and eligibility are subject to confirmation.</Text>
      <Modal
        animationType="slide"
        transparent
        visible={locationSheetOpen}
        onRequestClose={() => setLocationSheetOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <View style={[styles.locationSheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Enter your ride locations</Text>
              <Pressable accessibilityLabel="Close location picker" onPress={() => setLocationSheetOpen(false)} style={styles.sheetClose}>
                <Icon icon={X} size={18} />
              </Pressable>
            </View>

            <View style={styles.locationFields}>
              <View style={styles.markerColumn}>
                <View style={styles.pickupMarker} />
                <View style={styles.locationDashes} />
                <View style={styles.dropMarker} />
              </View>
              <View style={styles.locationFieldColumn}>
                <Pressable onPress={() => openLocationSearch('pickup')} style={styles.locationField}>
                  <Text style={styles.fieldLabel}>PICKUP</Text>
                  <Text numberOfLines={1} style={styles.fieldValue}>
                    {pickup?.label ?? 'Choose pickup'}
                    {pickup?.address ? ` · ${pickup.address}` : ''}
                  </Text>
                </Pressable>
                <Pressable onPress={() => openLocationSearch('drop')} style={styles.locationField}>
                  <Text style={styles.fieldLabel}>DROP</Text>
                  <Text numberOfLines={1} style={styles.fieldValue}>
                    {drop?.label ?? 'Where to?'}
                    {drop?.address ? ` · ${drop.address}` : ''}
                  </Text>
                </Pressable>
              </View>
              <Pressable
                accessibilityLabel="Swap pickup and destination"
                disabled={!pickup || !drop}
                onPress={swapLocations}
                style={styles.swapButton}
              >
                <Icon icon={ArrowDownUp} size={17} />
              </Pressable>
            </View>

            <Pressable disabled={locating} onPress={() => void resolveCurrentLocation()} style={styles.currentButton}>
              {locating ? <ActivityIndicator size="small" color={colors.black} /> : <LiveLocationIcon size={18} />}
              <Text style={styles.currentText}>{locating ? 'Resolving address…' : 'Current location'}</Text>
            </Pressable>
            {locationError ? <Text accessibilityRole="alert" style={styles.locationError}>{locationError}</Text> : null}
            <Pressable
              accessibilityRole="button"
              disabled={!pickup || !drop}
              onPress={continueToRoute}
              style={[styles.continueButton, (!pickup || !drop) && styles.continueDisabled]}
            >
              <Text style={styles.continueText}>Continue</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  locationSheet: {
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: colors.white,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  sheetTitle: {
    color: colors.black,
    fontSize: 20,
    fontWeight: '700',
  },
  sheetClose: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: colors.greyLight,
  },
  locationFields: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.sm,
  },
  markerColumn: {
    width: 20,
    height: 118,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickupMarker: {
    width: 9,
    height: 9,
    borderWidth: 2,
    borderColor: colors.black,
    borderRadius: 5,
  },
  locationDashes: {
    width: 1,
    height: 36,
    borderLeftWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#B8B8B8',
  },
  dropMarker: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.black,
  },
  locationFieldColumn: {
    flex: 1,
  },
  locationField: {
    minHeight: 58,
    justifyContent: 'center',
  },
  fieldLabel: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
  },
  fieldValue: {
    marginTop: 3,
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
  },
  swapButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
  },
  currentButton: {
    minHeight: 46,
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.greyLight,
  },
  currentText: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
  },
  locationError: {
    marginTop: spacing.sm,
    color: '#B42318',
    fontSize: 12,
  },
  continueButton: {
    minHeight: 48,
    marginTop: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.black,
  },
  continueDisabled: {
    backgroundColor: '#CFCFCF',
  },
  continueText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
