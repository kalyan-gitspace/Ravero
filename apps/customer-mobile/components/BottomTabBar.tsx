import { useEffect, useState } from 'react';
import { CalendarDays, CircleUserRound, House, LayoutGrid } from 'lucide-react-native';
import { usePathname, useRouter } from 'expo-router';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing } from '@ravero/design-tokens';
import { Icon } from './Icon';

const tabs = [
  { label: 'Home', path: '/(tabs)', icon: House, selectedPath: '/' },
  { label: 'Categories', path: '/(tabs)/categories', icon: LayoutGrid, selectedPath: '/categories' },
  { label: 'Bookings', path: '/(tabs)/bookings', icon: CalendarDays, selectedPath: '/bookings' },
  { label: 'Profile', path: '/(tabs)/profile', icon: CircleUserRound, selectedPath: '/profile' },
] as const;

export function BottomTabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [containerWidth, setContainerWidth] = useState(0);
  const [movingX] = useState(() => new Animated.Value(0));
  const selectedIndex = tabs.findIndex((tab) =>
    tab.selectedPath === '/'
      ? pathname === '/' || pathname === tab.path
      : pathname === tab.selectedPath || pathname.startsWith(`${tab.selectedPath}/`),
  );

  useEffect(() => {
    if (containerWidth <= 0 || selectedIndex < 0) return;
    const tabWidth = containerWidth / tabs.length;
    Animated.timing(movingX, {
      toValue: tabWidth * selectedIndex + (tabWidth - 42) / 2 + 4,
      duration: 360,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: true,
    }).start();
  }, [containerWidth, movingX, selectedIndex]);

  return (
    <View
      pointerEvents="box-none"
      nativeID="customer-tab-bar-positioner"
      style={[styles.positioner, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
    >
      <View
        nativeID="customer-tab-bar-container"
        onLayout={(event) => setContainerWidth(event.nativeEvent.layout.width)}
        style={styles.container}
      >
        <View style={styles.tabs}>
          {containerWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.movingIndicator, { transform: [{ translateX: movingX }] }]}
            />
          ) : null}
          {tabs.map((tab) => {
            const selected =
              tab.selectedPath === '/'
                ? pathname === '/' || pathname === tab.path
                : pathname === tab.selectedPath || pathname.startsWith(`${tab.selectedPath}/`);

            return (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                key={tab.path}
                onPress={() => router.replace(tab.path)}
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
