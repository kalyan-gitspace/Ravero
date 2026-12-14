import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing } from '@ravero/design-tokens';
import type { SelectedLocation } from '../../src/api/types';
import type { LocationTarget } from '../../src/location/types';

interface PickupDropLocationBoxProps {
  pickup: SelectedLocation | null;
  drop: SelectedLocation | null;
  activeTarget: LocationTarget;
  onSelectTarget: (target: LocationTarget) => void;
}

export function PickupDropLocationBox({
  pickup,
  drop,
  activeTarget,
  onSelectTarget,
}: PickupDropLocationBoxProps) {
  return (
    <View style={styles.bookingCard}>
      <View style={styles.fieldColumn}>
        <View style={styles.fieldMarkerColumn}>
          <View style={styles.pickupMarker} />
          <View style={styles.routeDashes} />
          <View style={styles.dropMarker} />
        </View>
        <View style={styles.fields}>
          <Pressable
            accessibilityLabel={`Pickup: ${pickup?.label || pickup?.address || 'Choose pickup'}`}
            accessibilityRole="button"
            accessibilityState={{ selected: activeTarget === 'pickup' }}
            onPress={() => onSelectTarget('pickup')}
            style={[
              styles.locationField,
              activeTarget === 'pickup' && styles.activeLocationField,
            ]}
          >
            <Text
              style={[
                styles.fieldLabel,
                activeTarget === 'pickup' && styles.activeFieldLabel,
              ]}
            >
              PICKUP
            </Text>
            <Text numberOfLines={1} style={styles.fieldValue}>
              {pickup?.label || pickup?.address || 'Choose pickup'}
              {pickup?.address && pickup.label ? (
                <Text style={styles.addressInline}> · {pickup.address}</Text>
              ) : null}
            </Text>
          </Pressable>
          <View style={styles.divider} />
          <Pressable
            accessibilityLabel={`Drop: ${drop?.label || drop?.address || 'Where to?'}`}
            accessibilityRole="button"
            accessibilityState={{ selected: activeTarget === 'drop' }}
            onPress={() => onSelectTarget('drop')}
            style={[
              styles.locationField,
              activeTarget === 'drop' && styles.activeLocationField,
            ]}
          >
            <Text
              style={[
                styles.fieldLabel,
                activeTarget === 'drop' && styles.activeFieldLabel,
              ]}
            >
              DROP
            </Text>
            <Text numberOfLines={1} style={styles.fieldValue}>
              {drop?.label || drop?.address || 'Where to?'}
              {drop?.address && drop.label ? (
                <Text style={styles.addressInline}> · {drop.address}</Text>
              ) : null}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bookingCard: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    backgroundColor: colors.white,
  },
  fieldColumn: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.md,
  },
  fieldMarkerColumn: {
    width: 14,
    alignItems: 'center',
    paddingTop: 23,
    paddingBottom: 20,
  },
  pickupMarker: {
    width: 9,
    height: 9,
    borderWidth: 2,
    borderColor: colors.black,
    borderRadius: 5,
  },
  routeDashes: {
    height: 28,
    marginVertical: 3,
    borderLeftWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#B8B8B8',
  },
  dropMarker: {
    width: 9,
    height: 9,
    backgroundColor: colors.black,
  },
  fields: {
    flex: 1,
  },
  locationField: {
    minHeight: 59,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    borderRadius: radii.sm,
  },
  activeLocationField: {
    backgroundColor: colors.greyLight,
  },
  fieldLabel: {
    marginBottom: 4,
    color: colors.textSecondary,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  activeFieldLabel: {
    color: colors.black,
  },
  fieldValue: {
    color: colors.black,
    fontSize: 13,
    fontWeight: '600',
  },
  addressInline: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '400',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
});
