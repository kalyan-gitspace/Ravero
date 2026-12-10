import { StyleSheet, View } from 'react-native';

interface LiveLocationIconProps {
  size?: number;
}

export function LiveLocationIcon({ size = 20 }: LiveLocationIconProps) {
  const dotSize = size * 0.42;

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