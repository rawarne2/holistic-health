import { sumNutrients } from '@hh/shared';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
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

type Props = {
  meal: Meal;
  onPress: () => void;
  /** Its place in a list drawn as one card (`groupedRow`). A card of its own without it. */
  shape?: ViewStyle;
};

/** One past meal in Recents: label, when, what was in it, and calories. */
export function MealRow({ meal, onPress, shape }: Props) {
  const kcal = Math.round(sumNutrients(meal.meal_items).kcal);
  const when = whenLabel(meal.eaten_at);
  const names = meal.meal_items.map((item) => item.name).join(', ');
  // Spoken as one sentence, e.g. "Breakfast, today 8:05 AM, 540 calories: oats, banana, coffee".
  const spokenWhen = when.replace(/^(Today|Yesterday)/, (word) => word.toLowerCase());
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${capitalize(meal.meal_type)}, ${spokenWhen}, ${kcal} calories: ${names}`}
      accessibilityHint="Adds these items to your tray"
      onPress={onPress}
    >
      {({ pressed }) => (
        <ThemedView type={pressed ? 'backgroundSelected' : 'backgroundElement'} style={[styles.row, shape]}>
          <View style={styles.titleRow}>
            <ThemedText type="smallBold" style={styles.title}>
              {capitalize(meal.meal_type)}
            </ThemedText>
            <ThemedText type="smallBold" style={styles.title}>
              {kcal} kcal
            </ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
            {names}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {when}
          </ThemedText>
        </ThemedView>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.half },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: Spacing.three },
  title: { fontSize: 16, fontVariant: ['tabular-nums'] },
});
