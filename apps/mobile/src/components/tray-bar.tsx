import { trayTotals } from '@hh/shared';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { useTray } from '@/ctx/tray';

/** The bar's height: one 20pt line of text plus its padding above and below. */
export const TRAY_BAR_HEIGHT = 20 + 2 * Spacing.three;

/** How far the bar sits above the bottom of the screen. */
export function useTrayBarBottom(): number {
  const insets = useSafeAreaInsets();
  // The tab bar is BottomTabInset tall and sits on top of the home-indicator area (insets.bottom); float a small gap above both.
  return insets.bottom + BottomTabInset + Spacing.two;
}

/**
 * The collapsed tray: how many items and calories are waiting. Tap to open it.
 * Hidden when empty, unless a logged entry is being edited (its items may all have been removed).
 * `lift` raises it above another bar in the same spot.
 */
export function TrayBar({ lift = 0 }: { lift?: number }) {
  const { tray } = useTray();
  const bottom = useTrayBarBottom() + lift;
  const count = tray.items.length;
  const editing = tray.editingMealId !== null;
  if (count === 0 && !editing) return null;

  const items = `${count} item${count === 1 ? '' : 's'}`;
  const kcal = Math.round(trayTotals(tray.items).kcal);
  const parts = [editing ? 'Editing' : null, items, count > 0 ? `${kcal} kcal` : null].filter(Boolean);
  const spoken = `Open ${editing ? 'the entry you are editing' : 'tray'}: ${items}${count > 0 ? `, ${kcal} calories` : ''}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      onPress={() => router.push('/tray')}
      style={[styles.wrap, { bottom }]}
    >
      <ThemedView type="accent" style={styles.bar}>
        <ThemedText type="smallBold" themeColor="onAccent" numberOfLines={1} style={styles.label}>
          {parts.join(' · ')}
        </ThemedText>
        <ThemedText type="smallBold" themeColor="onAccent">
          Review ›
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: Spacing.four, right: Spacing.four },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.card,
    // A soft drop shadow lifts the bar off the content (iOS shadow; elevation on Android).
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  label: { flexShrink: 1 },
});
