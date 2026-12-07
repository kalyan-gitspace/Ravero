import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing } from '@ravero/design-tokens';

interface TitaniumRedemptionToastProps {
  points: number;
  top?: number;
  onDismiss: () => void;
}

export function TitaniumRedemptionToast({
  points,
  top = spacing.md,
  onDismiss,
}: TitaniumRedemptionToastProps) {
  const dismissRef = useRef(onDismiss);

  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    const timer = setTimeout(() => dismissRef.current(), 3000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View pointerEvents="none" style={[styles.toast, { top }]}>
      <Text accessibilityRole="alert" style={styles.message}>
        Applied {points} Ti points successfully!
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    zIndex: 50,
    alignSelf: 'center',
    maxWidth: '90%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.black,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 8,
  },
  message: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
});
