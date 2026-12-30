import { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SlidersHorizontal } from 'lucide-react-native';

// ============================================================================
// ADJUSTABLE PILOT HOME OVERLAY CONSTANTS
// Modify values here to tune pill typography, floating button layout, and sheet.
// ============================================================================

// 1) Earnings pill dimensions & position
const earningsPillWidth: number | 'auto' = 'auto'; // Compact content-driven width or numeric px width
const earningsPillBorderRadius = 18;               // Pill corner radius
const earningsPillPaddingHorizontal = 15;          // Left/right inner padding of the pill
const earningsPillPaddingVertical = 7;             // Top/bottom inner padding of the pill
const earningsPillTopOffset = 12;                  // Distance from top of map stage (below RAVERO header)

// 2) Earnings Digital-7 digits & ₹ symbol styling
const earningsDigitFontSize = 24;                  // Font size of Digital-7 numeric amount (0.00)
const earningsDigitLineHeight = 28;                // Line height of Digital-7 digits for vertical centering
const earningsDigitLetterSpacing = 0.8;            // Horizontal spacing between Digital-7 digits
const earningsDigitThickness = 0.6;                // Perceived boldness/thickness via subtle white text-shadow (0 = thin, 0.4-0.9 = thicker)
const earningsRupeeFontSize = 19;                  // Font size of the ₹ symbol
const earningsRupeeVerticalOffset = 0;             // Vertical fine-tuning of ₹ relative to digits (negative = up, positive = down)
const earningsRupeeDigitGap = 6;                   // Horizontal gap between ₹ and the digits

// 3) Floating Filter, ON/OFF, and GPS buttons (shared horizontal row)
const filterButtonSize = 54;                       // Diameter of circular Filter button
const filterButtonHorizontalOffset = 6;            // Horizontal inset of Filter button from left edge of sheet unit
const dutyButtonSize = 64;                         // Diameter of circular ON/OFF duty button
const dutyButtonHorizontalOffset = 0;              // Horizontal offset from exact screen center (0 = centered)
const gpsButtonSize = 54;                          // Diameter of circular GPS recenter button
const gpsButtonHorizontalOffset = 6;               // Horizontal inset of GPS button from right edge of sheet unit
const floatingControlsRowVerticalOffset = 0;       // Vertical fine-tuning of the entire controls row (negative = up, positive = down)
const floatingControlsRowBottomGap = 14;           // Vertical gap between the controls row and top edge of the swipeable card

// 4) Swipeable duty status bottom sheet
const sheetBottomOffset = 118;                     // Distance from bottom of stage to clear the fixed bottom navbar
const sheetCollapsedPosition = 178;                // Collapsed sheet height
const sheetExpandedPosition = 310;                 // Expanded sheet height

interface PilotHomeSheetProps {
  isAvailable: boolean;
  activeTarget: {
    name: string;
    address: string;
  } | null;
  dutyStartedAt?: string | null;
  dutyDate?: string | null;
  cumulativeDutyMs?: number;
  working: boolean;
  earningsLoading: boolean;
  todayEarnings: number;
  dutyError?: string | null;
  onToggleDuty: () => void;
  onOpenFilters: () => void;
  onRecenter: () => void;
}

export function PilotHomeSheet({
  isAvailable,
  activeTarget,
  dutyStartedAt,
  dutyDate,
  cumulativeDutyMs = 0,
  working,
  earningsLoading,
  todayEarnings,
  dutyError,
  onToggleDuty,
  onOpenFilters,
  onRecenter,
}: PilotHomeSheetProps) {
  const [expanded, setExpanded] = useState(false);
  const [height] = useState(() => new Animated.Value(sheetCollapsedPosition));
  const [pulse] = useState(() => new Animated.Value(0.35));
  const [clockNow, setClockNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isAvailable) return undefined;
    const interval = setInterval(() => setClockNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [isAvailable]);

  const istParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date(clockNow));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    istParts.find((item) => item.type === type)?.value ?? '';
  const dateLabel = `${part('day')}-${part('month')}-${part('year')}`;
  const dutyStartMs = dutyStartedAt ? Date.parse(dutyStartedAt) : NaN;
  const elapsedSeconds = Math.max(
    0,
    Math.floor(
      (() => {
        const now = new Date(clockNow);
        const istNow = new Date(now.getTime() + 330 * 60 * 1000);
        const istToday = `${istNow.getUTCFullYear()}-${String(istNow.getUTCMonth() + 1).padStart(2, '0')}-${String(istNow.getUTCDate()).padStart(2, '0')}`;
        const base = dutyDate === istToday ? cumulativeDutyMs : 0;
        const istMidnightUtc =
          Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) -
          330 * 60 * 1000;
        const segmentStart = isAvailable && Number.isFinite(dutyStartMs)
          ? Math.max(dutyStartMs, istMidnightUtc)
          : istMidnightUtc;
        const activeSegment = isAvailable && Number.isFinite(dutyStartMs)
          ? Math.max(0, clockNow - segmentStart)
          : 0;
        return (base + activeSegment) / 1000;
      })(),
    ),
  );
  const elapsedHours = Math.floor(elapsedSeconds / 3600);
  const elapsedMinutes = Math.floor((elapsedSeconds % 3600) / 60);
  const elapsedRemainder = elapsedSeconds % 60;
  const timeLabel = [
    String(elapsedHours).padStart(2, '0'),
    String(elapsedMinutes).padStart(2, '0'),
    String(elapsedRemainder).padStart(2, '0'),
  ].join(':');

  useEffect(() => {
    if (!isAvailable) {
      pulse.stopAnimation();
      pulse.setValue(0.35);
      return;
    }
    const useNativeDriver = Platform.OS !== 'web';
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver }),
        Animated.timing(pulse, { toValue: 0.35, duration: 750, useNativeDriver }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [isAvailable, pulse]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => {
          const base = expanded ? sheetExpandedPosition : sheetCollapsedPosition;
          height.setValue(
            Math.max(sheetCollapsedPosition, Math.min(sheetExpandedPosition, base - gesture.dy)),
          );
        },
        onPanResponderRelease: (_, gesture) => {
          const nextExpanded =
            gesture.dy < -35
              ? true
              : gesture.dy > 35
                ? false
                : gesture.vy < -0.55
                  ? true
                  : gesture.vy > 0.55
                    ? false
                    : expanded;
          setExpanded(nextExpanded);
          Animated.spring(height, {
            toValue: nextExpanded ? sheetExpandedPosition : sheetCollapsedPosition,
            damping: 24,
            stiffness: 300,
            velocity: gesture.vy,
            useNativeDriver: false,
          }).start();
        },
      }),
    [expanded, height],
  );

  return (
    <View style={styles.foreground} pointerEvents="box-none">
      <View
        pointerEvents="box-none"
        style={[styles.earningsPillRow, { top: earningsPillTopOffset }]}
      >
        <View
          nativeID="pilot-earnings-pill"
          style={[
            styles.earningsPill,
            {
              width: earningsPillWidth,
              borderRadius: earningsPillBorderRadius,
              paddingHorizontal: earningsPillPaddingHorizontal,
              paddingVertical: earningsPillPaddingVertical,
              gap: earningsRupeeDigitGap,
            },
          ]}
        >
          <Text
            nativeID="pilot-earnings-rupee"
            selectable={false}
            style={[
              styles.rupeeSymbol,
              {
                fontSize: earningsRupeeFontSize,
                lineHeight: earningsDigitLineHeight,
                transform: [{ translateY: earningsRupeeVerticalOffset }],
              },
            ]}
          >
            ₹
          </Text>
          <Text
            nativeID="pilot-earnings-digits"
            selectable={false}
            style={[
              styles.earningsAmount,
              {
                fontSize: earningsDigitFontSize,
                lineHeight: earningsDigitLineHeight,
                letterSpacing: earningsDigitLetterSpacing,
                ...(earningsDigitThickness > 0
                  ? {
                    textShadowColor: '#FFFFFF',
                    textShadowOffset: { width: earningsDigitThickness * 0.5, height: 0 },
                    textShadowRadius: earningsDigitThickness,
                  }
                  : null),
              },
            ]}
          >
            {earningsLoading ? '--.--' : todayEarnings.toFixed(2)}
          </Text>
        </View>
      </View>

      <View
        {...panResponder.panHandlers}
        nativeID="pilot-sheet-unit"
        pointerEvents="box-none"
        style={[styles.sheetUnit, { bottom: sheetBottomOffset }]}
      >
        <View
          nativeID="pilot-floating-controls-row"
          pointerEvents="box-none"
          style={[
            styles.floatingControlsRow,
            {
              marginBottom: floatingControlsRowBottomGap,
              transform: [{ translateY: floatingControlsRowVerticalOffset }],
            },
          ]}
        >
          <View pointerEvents="box-none" style={styles.leftControlSlot}>
            <Pressable
              accessibilityLabel="Filter rides"
              accessibilityRole="button"
              disabled={false}
              nativeID="pilot-filter-button"
              onPress={onOpenFilters}
              style={[
                styles.circleControlButton,
                {
                  marginLeft: filterButtonHorizontalOffset,
                  width: filterButtonSize,
                  height: filterButtonSize,
                  borderRadius: filterButtonSize / 2,
                },
              ]}
            >
              <SlidersHorizontal color="#10120E" size={22} strokeWidth={2.2} />
            </Pressable>
          </View>

          <View
            pointerEvents="box-none"
            style={[
              styles.centerControlSlot,
              dutyButtonHorizontalOffset !== 0
                ? { transform: [{ translateX: dutyButtonHorizontalOffset }] }
                : null,
            ]}
          >
            <Pressable
              accessibilityLabel={isAvailable ? 'Go off duty' : 'Go on duty'}
              accessibilityRole="button"
              accessibilityState={{ disabled: working, busy: working }}
              disabled={working}
              nativeID="pilot-duty-button"
              onPress={onToggleDuty}
              style={[
                styles.dutyButton,
                isAvailable ? styles.dutyOn : styles.dutyOff,
                {
                  width: dutyButtonSize,
                  height: dutyButtonSize,
                  borderRadius: dutyButtonSize / 2,
                },
              ]}
            >
              <Text selectable={false} style={styles.dutyButtonText}>
                {working ? '...' : isAvailable ? 'OFF' : 'ON'}
              </Text>
            </Pressable>
          </View>

          <View pointerEvents="box-none" style={styles.rightControlSlot}>
            <Pressable
              accessibilityLabel="Recenter map on current location"
              accessibilityRole="button"
              nativeID="pilot-gps-button"
              onPress={onRecenter}
              style={[
                styles.circleControlButton,
                {
                  marginRight: gpsButtonHorizontalOffset,
                  width: gpsButtonSize,
                  height: gpsButtonSize,
                  borderRadius: gpsButtonSize / 2,
                },
              ]}
            >
              <View style={styles.locationHalo}>
                <View style={styles.locationDot} />
              </View>
            </Pressable>
          </View>
        </View>

        <Animated.View nativeID="pilot-status-sheet" style={[styles.sheet, { height }]}>
          <Pressable
            accessibilityLabel={expanded ? 'Collapse status card' : 'Expand status card'}
            accessibilityRole="button"
            onPress={() => {
              const nextExpanded = !expanded;
              setExpanded(nextExpanded);
              Animated.spring(height, {
                toValue: nextExpanded ? sheetExpandedPosition : sheetCollapsedPosition,
                damping: 18,
                stiffness: 220,
                useNativeDriver: false,
              }).start();
            }}
            style={styles.handleArea}
          >
            <View style={styles.handle} />
          </Pressable>

          <View style={styles.status}>
            <Text nativeID="pilot-status-title" selectable={false} style={styles.statusTitle}>
              {isAvailable ? "You're on duty" : "You're off duty"}
            </Text>
            {isAvailable ? (
              <View style={styles.searchingRow}>
                <Animated.View style={[styles.searchingDot, { opacity: pulse }]} />
                <Text selectable={false} style={styles.searchingText}>Searching for rides</Text>
              </View>
            ) : null}
            <View style={styles.loginInfoRow}>
              <View style={styles.loginInfoColumn}>
                <Text style={[styles.loginHeading, isAvailable && styles.loginHeadingUnderlined]}>Today</Text>
                <Text selectable={false} style={styles.loginValue}>{dateLabel}</Text>
              </View>
              <View style={styles.loginInfoDivider} />
              <View style={styles.loginInfoColumn}>
                <Text style={[styles.loginHeading, isAvailable && styles.loginHeadingUnderlined]}>Login time</Text>
                <Text selectable={false} style={styles.loginTime}>{timeLabel}</Text>
              </View>
            </View>
            {activeTarget ? (
              <View style={styles.targetingBox}>
                <Text style={styles.targetingHeading}>Targeting</Text>
                <Text style={styles.targetingAddress}>
                  {`${activeTarget.name} - ${activeTarget.address}`}
                </Text>
              </View>
            ) : null}
            {dutyError ? (
              <Text accessibilityRole="alert" nativeID="pilot-duty-error" selectable={false} style={styles.dutyErrorText}>
                {dutyError}
              </Text>
            ) : null}
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  foreground: {
    ...StyleSheet.absoluteFill,
    zIndex: 5,
  },
  earningsPillRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  earningsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000000',
  },
  rupeeSymbol: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  earningsAmount: {
    color: '#FFFFFF',
    fontFamily: 'Digital7',
  },
  sheetUnit: {
    position: 'absolute',
    left: 12,
    right: 12,
  },
  floatingControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  leftControlSlot: {
    flex: 1,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  centerControlSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightControlSlot: {
    flex: 1,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  circleControlButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C8CDD4',
  },
  dutyButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dutyOn: {
    backgroundColor: '#E53935',
  },
  dutyOff: {
    backgroundColor: '#16A34A',
  },
  dutyButtonText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
  },
  locationHalo: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(66,133,244,0.18)',
  },
  locationDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#4285F4',
  },
  sheet: {
    width: '100%',
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 5,
    borderColor: '#000000',
    overflow: 'hidden',
  },
  handleArea: {
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D4D7D0',
  },
  status: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 10,
  },
  statusTitle: {
    color: '#10120E',
    fontFamily: 'AtWriter',
    fontSize: 20,
    lineHeight: 24,
  },
  searchingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  searchingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22A447',
  },
  searchingText: {
    color: '#687064',
    fontSize: 13,
    fontWeight: '700',
  },
  loginInfoRow: {
    width: '82%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  loginInfoColumn: {
    flex: 1,
    alignItems: 'center',
  },
  loginInfoDivider: {
    width: StyleSheet.hairlineWidth,
    height: 38,
    backgroundColor: '#D7DBD3',
  },
  loginHeading: {
    color: '#687064',
    fontSize: 16,
    fontWeight: '800',
  },
  loginHeadingUnderlined: {
    textDecorationLine: 'underline',
  },
  loginValue: {
    marginTop: 5,
    color: '#10120E',
    fontSize: 17,
    fontWeight: '800',
  },
  loginTime: {
    marginTop: 5,
    color: '#10120E',
    fontFamily: 'Digital7',
    fontSize: 24,
    lineHeight: 28,
  },
  targetingBox: {
    width: '82%',
    marginTop: 46,
    borderWidth: 1.5,
    borderColor: '#D32F2F',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  targetingHeading: {
    color: '#10120E',
    fontSize: 12,
    fontWeight: '800',
  },
  targetingAddress: {
    marginTop: 2,
    color: '#10120E',
    fontSize: 11,
    fontWeight: '400',
    lineHeight: 16,
  },
  dutyErrorText: {
    marginTop: 8,
    color: '#C62828',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    textAlign: 'center',
  },
});
