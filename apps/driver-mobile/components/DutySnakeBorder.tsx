import { Component, createRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, type LayoutChangeEvent, Platform, StyleSheet, View } from 'react-native';
import Svg, { Defs, Mask, Path, type PathProps, Rect } from 'react-native-svg';
import { buildDutySnakeGeometry } from '../utils/dutySnakeGeometry';

const DRAW_DURATION_MS = 2000;
const WIPE_DURATION_MS = 2000;
const SNAKE_STROKE_WIDTH = 8;
const WIPE_MASK_STROKE_WIDTH = 20;
const PEN_CORE_WIDTH = 11;
const PEN_GLOW_WIDTH = 18;
const PEN_DASH_LENGTH = 2;
const DASH_WRAP_GAP = 40;
const SNAKE_EASING = Easing.bezier(0.45, 0, 0.55, 1);

/**
 * react-native-svg's WebShape.setNativeProps merges `props.style` rather than flat props,
 * and react-native-web's Animated injects native-only `collapsable: false`.
 * Wrap `Path` on web only so Animated drives SVG stroke attributes without leaking `collapsable` to the DOM.
 */
class WebAnimatedPathBridge extends Component<PathProps & { collapsable?: boolean }> {
  private innerRef = createRef<Path>();

  setNativeProps(nativeProps: Record<string, unknown>) {
    const target = this.innerRef.current as
      | (Path & { setNativeProps?: (props: unknown) => void })
      | null;
    if (!target?.setNativeProps) {
      return;
    }
    const { collapsable: _collapsable, ...sanitizedProps } = nativeProps;
    if ('style' in sanitizedProps && sanitizedProps.style && typeof sanitizedProps.style === 'object') {
      target.setNativeProps(sanitizedProps);
    } else {
      target.setNativeProps({ style: sanitizedProps });
    }
  }

  render() {
    if (Platform.OS === 'web') {
      const { collapsable: _collapsable, ...webProps } = this.props;
      return <Path ref={this.innerRef} {...webProps} />;
    }
    return <Path ref={this.innerRef} {...this.props} />;
  }
}

const AnimatedPath = Animated.createAnimatedComponent(
  Platform.OS === 'web' ? WebAnimatedPathBridge : Path,
);

export function DutySnakeBorder({
  isAvailable,
  bottomOffset,
}: {
  isAvailable: boolean;
  bottomOffset: number;
}) {
  const wasAvailableRef = useRef(isAvailable);
  const pendingStartRef = useRef(false);
  const isAnimatingRef = useRef(false);
  const activeAnimationRef = useRef<Animated.CompositeAnimation | null>(null);

  const [drawProgress] = useState(() => new Animated.Value(0));
  const [wipeProgress] = useState(() => new Animated.Value(0));

  const [active, setActive] = useState(false);
  const [animationKind, setAnimationKind] = useState<'on' | 'off'>('on');
  const [size, setSize] = useState({ width: 0, height: 0 });

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((prev) =>
      Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
        ? prev
        : { width, height },
    );
  }, []);

  const geometry = useMemo(
    () => buildDutySnakeGeometry(size.width, size.height, bottomOffset),
    [size.width, size.height, bottomOffset],
  );
  const hasValidGeometry = geometry !== null;

  useEffect(() => {
    if (!wasAvailableRef.current && isAvailable) {
      wasAvailableRef.current = true;
      pendingStartRef.current = true;
      setAnimationKind('on');
      drawProgress.setValue(0);
      wipeProgress.setValue(0);
      setActive(true);
    } else if (wasAvailableRef.current && !isAvailable) {
      wasAvailableRef.current = false;
      activeAnimationRef.current?.stop();
      activeAnimationRef.current = null;
      isAnimatingRef.current = false;
      pendingStartRef.current = true;
      setAnimationKind('off');
      drawProgress.setValue(0);
      wipeProgress.setValue(0);
      setActive(true);
    }
  }, [drawProgress, isAvailable, wipeProgress]);

  useEffect(() => {
    if (!active || !pendingStartRef.current || !hasValidGeometry || isAnimatingRef.current) {
      return;
    }

    pendingStartRef.current = false;
    isAnimatingRef.current = true;
    drawProgress.setValue(0);
    wipeProgress.setValue(0);

    const sequence = Animated.sequence([
      Animated.timing(drawProgress, {
        toValue: 1,
        duration: DRAW_DURATION_MS,
        easing: SNAKE_EASING,
        useNativeDriver: false,
      }),
      Animated.timing(wipeProgress, {
        toValue: 1,
        duration: WIPE_DURATION_MS,
        easing: SNAKE_EASING,
        useNativeDriver: false,
      }),
    ]);

    activeAnimationRef.current = sequence;

    sequence.start(({ finished }) => {
      if (activeAnimationRef.current === sequence) {
        activeAnimationRef.current = null;
      }
      isAnimatingRef.current = false;
      if (finished) {
        setActive(false);
      }
    });
  }, [active, drawProgress, hasValidGeometry, wipeProgress]);

  useEffect(() => {
    return () => {
      activeAnimationRef.current?.stop();
      activeAnimationRef.current = null;
      isAnimatingRef.current = false;
      pendingStartRef.current = false;
    };
  }, []);

  const animations = useMemo(() => {
    const perimeter = geometry?.perimeter ?? 1;
    const strokeDasharray = [perimeter, perimeter + DASH_WRAP_GAP];
    const penGap = perimeter + DASH_WRAP_GAP;
    const penDasharray = [PEN_DASH_LENGTH, penGap];
    const penCycle = PEN_DASH_LENGTH + penGap;
    const penStartOffset = penCycle + PEN_DASH_LENGTH / 2;
    const penEndOffset = penStartOffset - perimeter;

    return {
      strokeDasharray,
      penDasharray,
      drawOffset: drawProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [perimeter, 0],
      }),
      drawStrokeOpacity: drawProgress.interpolate({
        inputRange: [0, 0.005, 1],
        outputRange: [0, 1, 1],
      }),
      wipeMaskOffset: wipeProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [perimeter, 0],
      }),
      wipeMaskOpacity: wipeProgress.interpolate({
        inputRange: [0, 0.005, 1],
        outputRange: [0, 1, 1],
      }),
      drawPenOffset: drawProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [penStartOffset, penEndOffset],
      }),
      drawPenOpacity: drawProgress.interpolate({
        inputRange: [0, 0.015, 0.985, 1],
        outputRange: [0, 1, 1, 0],
      }),
      drawGlowOpacity: drawProgress.interpolate({
        inputRange: [0, 0.015, 0.985, 1],
        outputRange: [0, 0.34, 0.34, 0],
      }),
      wipePenOffset: wipeProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [penStartOffset, penEndOffset],
      }),
      wipePenOpacity: wipeProgress.interpolate({
        inputRange: [0, 0.015, 0.985, 1],
        outputRange: [0, 1, 1, 0],
      }),
      wipeGlowOpacity: wipeProgress.interpolate({
        inputRange: [0, 0.015, 0.985, 1],
        outputRange: [0, 0.34, 0.34, 0],
      }),
    };
  }, [drawProgress, geometry?.perimeter, wipeProgress]);

  const strokePalette = animationKind === 'off'
    ? { main: '#EF4444', glow: '#FCA5A5', core: '#FEE2E2' }
    : { main: '#22C55E', glow: '#86EFAC', core: '#DCFCE7' };

  return (
    <View
      nativeID="pilot-duty-snake-layer"
      pointerEvents="none"
      onLayout={handleLayout}
      style={styles.layer}
    >
      {active && geometry ? (
        <Svg
          width={geometry.width}
          height={geometry.height}
          viewBox={`0 0 ${geometry.width} ${geometry.height}`}
          pointerEvents="none"
        >
          <Defs>
            <Mask
              id="dutyBorderWipe"
              x={0}
              y={0}
              width={geometry.width}
              height={geometry.height}
              maskUnits="userSpaceOnUse"
              maskType="luminance"
            >
              <Rect x={0} y={0} width={geometry.width} height={geometry.height} fill="#FFFFFF" />
              <AnimatedPath
                d={geometry.path}
                fill="none"
                stroke="#000000"
                strokeWidth={WIPE_MASK_STROKE_WIDTH}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={animations.wipeMaskOpacity}
                strokeDasharray={animations.strokeDasharray}
                strokeDashoffset={animations.wipeMaskOffset}
              />
            </Mask>
          </Defs>

          <AnimatedPath
            d={geometry.path}
            fill="none"
            stroke={strokePalette.main}
            strokeWidth={SNAKE_STROKE_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={animations.drawStrokeOpacity}
            strokeDasharray={animations.strokeDasharray}
            strokeDashoffset={animations.drawOffset}
            mask="url(#dutyBorderWipe)"
          />

          <AnimatedPath
            d={geometry.path}
            fill="none"
            stroke={strokePalette.glow}
            strokeWidth={PEN_GLOW_WIDTH}
            strokeOpacity={animations.drawGlowOpacity}
            strokeLinecap="round"
            strokeDasharray={animations.penDasharray}
            strokeDashoffset={animations.drawPenOffset}
          />
          <AnimatedPath
            d={geometry.path}
            fill="none"
            stroke={strokePalette.core}
            strokeWidth={PEN_CORE_WIDTH}
            strokeOpacity={animations.drawPenOpacity}
            strokeLinecap="round"
            strokeDasharray={animations.penDasharray}
            strokeDashoffset={animations.drawPenOffset}
          />

          <AnimatedPath
            d={geometry.path}
            fill="none"
            stroke={strokePalette.glow}
            strokeWidth={PEN_GLOW_WIDTH}
            strokeOpacity={animations.wipeGlowOpacity}
            strokeLinecap="round"
            strokeDasharray={animations.penDasharray}
            strokeDashoffset={animations.wipePenOffset}
          />
          <AnimatedPath
            d={geometry.path}
            fill="none"
            stroke={strokePalette.core}
            strokeWidth={PEN_CORE_WIDTH}
            strokeOpacity={animations.wipePenOpacity}
            strokeLinecap="round"
            strokeDasharray={animations.penDasharray}
            strokeDashoffset={animations.wipePenOffset}
          />
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    zIndex: 10,
  },
});
