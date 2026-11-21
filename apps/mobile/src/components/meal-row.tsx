import { sumNutrients } from '@hh/shared';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import type { Meal } from '@/lib/meals';

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function whenLabel(iso: string): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return `Today ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday ${time}`;
  return `${date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`;
}

/** One past meal in Recents: label, when, what was in it, and calories. */
export function MealRow({ meal, onPress }: { meal: Meal; onPress: () => void }) {
  const kcal = Math.round(sumNutrients(meal.meal_items).kcal);
  return (
    <Pressable accessibilityRole="button" onPress={onPress}>
      <ThemedView type="backgroundElement" style={styles.row}>
        <ThemedText type="smallBold">
          {capitalize(meal.meal_type)} · {whenLabel(meal.eaten_at)} · {kcal} kcal
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
          {meal.meal_items.map((item) => item.name).join(', ')}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
});
