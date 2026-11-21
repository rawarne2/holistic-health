import { trayTotals } from '@hh/shared';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useTray } from '@/ctx/tray';

/** The collapsed tray: how many items and calories are waiting. Tap to open it. Hidden when empty. */
export function TrayBar() {
  const { tray } = useTray();
  if (tray.items.length === 0) return null;
  const count = tray.items.length;
  const label = `${tray.editingMealId ? 'Editing · ' : ''}${count} item${count === 1 ? '' : 's'} · ${Math.round(trayTotals(tray.items).kcal)} kcal`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open meal: ${label}`} onPress={() => router.push('/tray')} style={styles.wrap}>
      <ThemedView type="backgroundSelected" style={styles.bar}>
        <ThemedText type="smallBold">{label}</ThemedText>
        <ThemedText type="smallBold">Review ›</ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: Spacing.four, right: Spacing.four, bottom: BottomTabInset + Spacing.two },
  bar: { flexDirection: 'row', justifyContent: 'space-between', padding: Spacing.three, borderRadius: Spacing.three },
});
