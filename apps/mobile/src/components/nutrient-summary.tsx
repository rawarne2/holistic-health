import type { Nutrients } from '@hh/shared';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { grouped } from '@/lib/target-text';

type Props = {
  nutrients: Pick<Nutrients, 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g'>;
  /** A note under the numbers. */
  children?: ReactNode;
};

/** A card with the calories of what is being added, and its protein, carbs and fat. */
export function NutrientSummary({ nutrients, children }: Props) {
  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="heading" accessibilityRole="text" style={styles.kcal}>
        {grouped(nutrients.kcal)} kcal
      </ThemedText>
      <ThemedText themeColor="textSecondary">
        {nutrients.protein_g} g protein · {nutrients.carbs_g} g carbs · {nutrients.fat_g} g fat
      </ThemedText>
      {children}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.one },
  kcal: { fontVariant: ['tabular-nums'] },
});
