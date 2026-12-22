import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Navigation } from 'lucide-react-native';

interface PilotHomeSheetProps {
  isAvailable: boolean;
  isVerified: boolean;
  working: boolean;
  earningsLoading: boolean;
  todayEarnings: number;
  onToggleDuty: () => void;
  onRecenter: () => void;
}

export function PilotHomeSheet({
  isAvailable,
  isVerified,
  working,
  earningsLoading,
  todayEarnings,
  onToggleDuty,
  onRecenter,
}: PilotHomeSheetProps) {
  const [expanded, setExpanded] = useState(false);
  const height = useRef(new Animated.Value(178)).current;
  const pulse = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    if (!isAvailable) {
      pulse.stopAnimation();
      pulse.setValue(0.35);
      return;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.35, duration: 750, useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [isAvailable, pulse]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 6,
      onPanResponderMove: (_, gesture) => {
        const base = expanded ? 310 : 178;
        height.setValue(Math.max(178, Math.min(310, base - gesture.dy)));
      },
      onPanResponderRelease: (_, gesture) => {
        const nextExpanded =
          gesture.dy < -35
            ? true
            : gesture.dy > 35
              ? false
              : expanded;
        setExpanded(nextExpanded);
        Animated.spring(height, {
          toValue: nextExpanded ? 310 : 178,
          damping: 18,
          stiffness: 220,
          useNativeDriver: false,
        }).start();
      },
    }),
  ).current;

  return (
    <View style={styles.foreground} pointerEvents="box-none">
      <View style={styles.earningsPill}>
        <Text style={styles.rupeeSymbol}>₹</Text>
        <Text style={styles.earningsAmount}>
          {earningsLoading ? '--.--' : todayEarnings.toFixed(2)}
        </Text>
      </View>

      <Animated.View
        {...panResponder.panHandlers}
        style={[styles.sheet, { height }]}
      >
        <Pressable
          accessibilityLabel={expanded ? 'Collapse status card' : 'Expand status card'}
          accessibilityRole="button"
          onPress={() => {
            const nextExpanded = !expanded;
            setExpanded(nextExpanded);
            Animated.spring(height, {
              toValue: nextExpanded ? 310 : 178,
              damping: 18,
              stiffness: 220,
              useNativeDriver: false,
            }).start();
          }}
          style={styles.handleArea}
        >
          <View style={styles.handle} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: working || (!isAvailable && !isVerified) }}
          disabled={working || (!isAvailable && !isVerified)}
          onPress={onToggleDuty}
          style={[styles.dutyButton, isAvailable ? styles.dutyOn : styles.dutyOff]}
        >
          <Text style={styles.dutyButtonText}>
            {working ? 'Updating…' : isAvailable ? 'On Duty' : 'Off Duty'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityLabel="Recenter map on current location"
          accessibilityRole="button"
          onPress={onRecenter}
          style={styles.gpsButton}
        >
          <Navigation color="#4285F4" size={26} strokeWidth={2.4} />
        </Pressable>

        <View style={styles.status}>
          <Text style={styles.statusTitle}>
            {isAvailable ? "You're On Duty" : "You're Off Duty"}
          </Text>
          {isAvailable ? (
            <View style={styles.searchingRow}>
              <Animated.View style={[styles.searchingDot, { opacity: pulse }]} />
              <Text style={styles.searchingText}>Searching for rides</Text>
            </View>
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  foreground: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5,
  },
  earningsPill: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    left: 0,
    right: 0,
    width: 112,
    height: 38,
    marginHorizontal: 'auto',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 8,
    backgroundColor: '#000000',
  },
  rupeeSymbol: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  earningsAmount: {
    color: '#FFFFFF',
    fontSize: 20,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
  },
  sheet: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 104,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
  },
  handleArea: { height: 16, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 42, height: 4, borderRadius: 2, backgroundColor: '#D4D7D0' },
  dutyButton: {
    position: 'absolute',
    left: 18,
    top: 24,
    width: 132,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 27,
  },
  dutyOn: { backgroundColor: '#22A447' },
  dutyOff: { backgroundColor: '#D84A3A' },
  dutyButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  gpsButton: {
    position: 'absolute',
    right: 18,
    top: 24,
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 27,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C8CDD4',
  },
  status: { position: 'absolute', left: 18, right: 18, top: 88 },
  statusTitle: { color: '#10120E', fontSize: 18, fontWeight: '900' },
  searchingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
  searchingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22A447' },
  searchingText: { color: '#687064', fontSize: 13, fontWeight: '700' },
});
