import type { ComponentRef, RefObject } from 'react';
import { BlurView } from 'expo-blur';
import { StyleSheet, View } from 'react-native';

interface LiquidGlassLayerProps {
  blurTarget: RefObject<ComponentRef<typeof View> | null>;
  nativeID?: string;
}

export function LiquidGlassLayer({ blurTarget, nativeID }: LiquidGlassLayerProps) {
  return (
    <BlurView
      blurMethod="dimezisBlurViewSdk31Plus"
      blurTarget={blurTarget}
      intensity={20}
      nativeID={nativeID}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      tint="default"
    />
  );
}
