import { StyleSheet, View } from 'react-native';

interface LiveLocationIconProps {
  size?: number;
}

export function LiveLocationIcon({ size = 20 }: LiveLocationIconProps) {
  const originalDotSize = size * 0.42;
  const dotBorderWidth = 2;
  const dotSize =
    dotBorderWidth * 2 +
    (originalDotSize - dotBorderWidth * 2) * 1.24;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        styles.accuracyCircle,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <View
        style={[
          styles.dot,
          {
            width: dotSize,
            height: dotSize,
            borderRadius: dotSize / 2,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  accuracyCircle: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(66, 133, 244, 0.18)',
  },
  dot: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: '#4285F4',
  },
});