import { useEffect, useState } from 'react';
import { CalendarDays, CircleUserRound, House, LayoutGrid } from 'lucide-react-native';
import { usePathname, useRouter } from 'expo-router';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing } from '@ravero/design-tokens';
import { Icon } from './Icon';

type NavigationTabId = 'home' | 'categories' | 'bookings' | 'profile';

const tabs = [
  { id: 'home', label: 'Home', path: '/(tabs)', icon: House, selectedPath: '/' },
  {
    id: 'categories',
    label: 'Categories',
    path: '/(tabs)/categories',
    icon: LayoutGrid,
    selectedPath: '/categories',
  },
  {
    id: 'bookings',
    label: 'Bookings',
    path: '/(tabs)/bookings',
    icon: CalendarDays,
    selectedPath: '/bookings',
  },
  {
    id: 'profile',
    label: 'Profile',
    path: '/(tabs)/profile',
    icon: CircleUserRound,
    selectedPath: '/profile',
  },
] as const;

const NAV_SELECTION_OFFSETS: Record<NavigationTabId, { x: number; y: number }> = {
  home: { x: 0, y: 0 },
  categories: { x: 0, y: 0 },
  bookings: { x: 0, y: 0 },
  profile: { x: 0, y: 0 },
};

export function BottomTabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [tabPositions, setTabPositions] = useState<
    Partial<Record<NavigationTabId, { x: number; width: number }>>
  >({});
  const [movingX] = useState(() => new Animated.Value(0));
  const [movingY] = useState(() => new Animated.Value(0));
  const selectedTab = tabs.find((tab) =>
    tab.selectedPath === '/'
      ? pathname === '/' || pathname === tab.path
      : pathname === tab.selectedPath || pathname.startsWith(`${tab.selectedPath}/`),
  );
  const selectedPosition = selectedTab ? tabPositions[selectedTab.id] : undefined;

  useEffect(() => {
    if (!selectedTab || !selectedPosition) return;
    const offset = NAV_SELECTION_OFFSETS[selectedTab.id];
    Animated.parallel([
      Animated.timing(movingX, {
        toValue: selectedPosition.x + (selectedPosition.width - 42) / 2 + offset.x,
        duration: 360,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
      Animated.timing(movingY, {
        toValue: offset.y,
        duration: 360,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
    ]).start();
  }, [movingX, movingY, selectedPosition, selectedTab]);

  return (
    <View
      pointerEvents="box-none"
      nativeID="customer-tab-bar-positioner"
      style={[styles.positioner, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
    >
      <View nativeID="customer-tab-bar-container" style={styles.container}>
        <View style={styles.tabs}>
          {selectedPosition ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.movingIndicator,
                { transform: [{ translateX: movingX }, { translateY: movingY }] },
              ]}
            />
          ) : null}
          {tabs.map((tab) => {
            const selected = selectedTab === tab;

            return (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                key={tab.path}
                onPress={() => router.replace(tab.path)}
                onLayout={(event) => {
                  const { x, width } = event.nativeEvent.layout;
                  setTabPositions((current) => {
                    const previous = current[tab.id];
                    if (previous?.x === x && previous.width === width) return current;
                    return { ...current, [tab.id]: { x, width } };
                  });
                }}
                style={styles.tab}
              >
                <View style={[styles.indicator, selected && styles.indicatorSelected]}>
                  <Icon
                    color={selected ? colors.white : colors.textSecondary}
                    icon={tab.icon}
                    size={20}
                    strokeWidth={selected ? 2 : 1.7}
                  />
                </View>
                <Text style={[styles.label, selected && styles.labelSelected]}>{tab.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  positioner: {
    position: 'absolute',
    right: spacing.md,
    bottom: 0,
    left: spacing.md,
    zIndex: 20,
    alignItems: 'center',
  },
  container: {
    width: '100%',
    maxWidth: 390,
    minHeight: 72,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 40,
    backgroundColor: 'transparent',
  },
  tabs: {
    width: '100%',
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  movingIndicator: {
    position: 'absolute',
    top: 11,
    left: 0,
    width: 42,
    height: 34,
    borderRadius: 18,
    backgroundColor: colors.black,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  indicator: {
    width: 42,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  indicatorSelected: {
    backgroundColor: 'transparent',
  },
  label: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '500',
  },
  labelSelected: {
    color: colors.black,
    fontWeight: '700',
  },
});
