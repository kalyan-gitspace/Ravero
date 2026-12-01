import type { ComponentRef, RefObject } from 'react';
import { BlurView } from 'expo-blur';
import { StyleSheet, View } from 'react-native';

interface LiquidGlassLayerProps {
  blurTarget: RefObject<ComponentRef<typeof View> | null>;
  borderRadius?: number;
  intensity?: number;
  nativeID?: string;
}

export function LiquidGlassLayer({
  blurTarget,
  borderRadius,
  intensity = 20,
  nativeID,
}: LiquidGlassLayerProps) {
  return (
    <BlurView
      blurMethod="dimezisBlurViewSdk31Plus"
      blurTarget={blurTarget}
      intensity={intensity}
      nativeID={nativeID}
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        borderRadius === undefined ? undefined : { borderRadius, overflow: 'hidden' },
        styles.layer,
      ]}
      tint="default"
    />
  );
}

const styles = StyleSheet.create({
  layer: {
    zIndex: 0,
  },
});
