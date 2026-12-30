import { trayTotals } from '@hh/shared';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { useTray } from '@/ctx/tray';
import { useLargeText } from '@/hooks/use-large-text';
import { trayWhen } from '@/lib/day';

/** The bar's height: one 20pt line of text plus its padding above and below. */
export const TRAY_BAR_HEIGHT = 20 + 2 * Spacing.three;

/** How far the bar sits above the bottom of the screen. */
export function useTrayBarBottom(): number {
  const insets = useSafeAreaInsets();
  // Together these clear the tab bar; float a small gap above it.
  return insets.bottom + BottomTabInset + Spacing.two;
}

/**
 * The collapsed tray: how many items and calories are waiting. Tap to open it.
 * Hidden when empty, unless a logged entry is being edited (its items may all have been removed) or the tray is
 * dated (a past day's Add to, or something from earlier): then it reads "Adding to Tue, Dec 8" or "Adding to today,
 * 1:15 PM" with a reset, so the date is never silent.
 * `lift` raises it above another bar in the same spot.
 */
export function TrayBar({ lift = 0 }: { lift?: number }) {
  const { tray, dispatch } = useTray();
  const bottom = useTrayBarBottom() + lift;
  // Large text needs the whole width for what is in the tray.
  const largeText = useLargeText();
  const count = tray.items.length;
  const editing = tray.editingMealId !== null;
  // An entry being edited always has its own time; only another day is worth a mention then.
  const when = trayWhen(tray.eatenAt);
  const day = editing && when?.startsWith('today') ? null : when;
  const datedOnly = count === 0 && !editing && day !== null;
  if (count === 0 && !editing && !datedOnly) return null;

  const items = `${count} item${count === 1 ? '' : 's'}`;
  const kcal = Math.round(trayTotals(tray.items).kcal);
  const parts = datedOnly
    ? [`Adding to ${day}`]
    : [editing ? 'Editing' : null, items, count > 0 ? `${kcal} kcal` : null, day].filter(Boolean);
  const spoken = datedOnly
    ? `Open tray: adding to ${day}`
    : `Open ${editing ? 'the entry you are editing' : 'tray'}: ${items}${count > 0 ? `, ${kcal} calories` : ''}${day ? `, on ${day}` : ''}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      // The bar is one VoiceOver element, which hides the reset button inside it; offer it as an action instead.
      accessibilityActions={datedOnly ? [{ name: 'reset', label: 'Reset date' }] : undefined}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'reset') dispatch({ type: 'clear' });
      }}
      onPress={() => router.push('/tray')}
      style={[styles.wrap, { bottom }]}
    >
      <ThemedView type="accent" style={styles.bar}>
        <ThemedText type="smallBold" themeColor="onAccent" numberOfLines={1} style={styles.label}>
          {parts.join(' · ')}
        </ThemedText>
        <View style={styles.trailing}>
          <ThemedText type="smallBold" themeColor="onAccent">
            {largeText ? '›' : 'Review ›'}
          </ThemedText>
          {datedOnly ? (
            // Pulled in so the 32pt button keeps the bar at TRAY_BAR_HEIGHT. A press here does not open the tray.
            <View style={styles.reset}>
              <IconButton icon="xmark" label="Reset date" color="onAccent" onPress={() => dispatch({ type: 'clear' })} />
            </View>
          ) : null}
        </View>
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
  trailing: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  reset: { marginVertical: -6, marginRight: -Spacing.one },
});
