import { sumNutrients } from '@hh/shared';
import type { ReactNode } from 'react';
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
  /** Without a time, no time is shown: a favorite meal is not from one day. */
  meal: Pick<Meal, 'meal_type' | 'meal_items'> & { eaten_at?: string };
  onPress: () => void;
  /** Shown in place of the meal type. */
  title?: string;
  /** A small button in the bottom corner, such as a heart. */
  action?: ReactNode;
  /** Its place in a list drawn as one card (`groupedRow`). A card of its own without it. */
  shape?: ViewStyle;
};

/** One past or favorite meal on the Food tab: label, when, what was in it, and calories. */
export function MealRow({ meal, onPress, title = capitalize(meal.meal_type), action, shape }: Props) {
  const kcal = Math.round(sumNutrients(meal.meal_items).kcal);
  const when = meal.eaten_at ? whenLabel(meal.eaten_at) : null;
  const names = meal.meal_items.map((item) => item.name).join(', ');
  // Spoken as one sentence, e.g. "Breakfast, today 8:05 AM, 540 calories: oats, banana, coffee".
  const spokenWhen = when?.replace(/^(Today|Yesterday)/, (word) => word.toLowerCase());
  // The last line leaves room for the button beside it.
  const besideAction = action ? styles.besideAction : null;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${[title, spokenWhen, `${kcal} calories`].filter(Boolean).join(', ')}: ${names}`}
        accessibilityHint="Adds these items to your tray"
        onPress={onPress}
      >
        {({ pressed }) => (
          <ThemedView type={pressed ? 'backgroundSelected' : 'backgroundElement'} style={[styles.row, shape]}>
            <View style={styles.titleRow}>
              <ThemedText type="smallBold" style={styles.title}>
                {title}
              </ThemedText>
              <ThemedText type="smallBold" style={styles.title}>
                {kcal} kcal
              </ThemedText>
            </View>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={2} style={when ? null : besideAction}>
              {names}
            </ThemedText>
            {when ? (
              <ThemedText type="small" themeColor="textSecondary" style={besideAction}>
                {when}
              </ThemedText>
            ) : null}
          </ThemedView>
        )}
      </Pressable>
      {/* A sibling of the tappable row, so tapping the button never opens the meal. */}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.half },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: Spacing.three },
  title: { flexShrink: 1, fontSize: 16, fontVariant: ['tabular-nums'] },
  besideAction: { paddingRight: Spacing.five },
  action: { position: 'absolute', right: Spacing.two, bottom: Spacing.two },
});
