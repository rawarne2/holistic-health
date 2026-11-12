import { mealTotals, type CaptureDraft } from '@hh/shared';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

/** Read-only view of a draft returned by the capture API. Editing arrives in Milestone 1. */
export function DraftView({ draft }: { draft: CaptureDraft }) {
  if (draft.kind === 'meal' && draft.meal) {
    const totals = mealTotals(draft.meal);
    return (
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="smallBold">Meal: {draft.meal.meal_type}</ThemedText>
        {draft.meal.items.map((item, index) => (
          <ThemedText key={`${item.name}-${index}`}>
            {item.quantity} {item.unit} {item.name}: {Math.round(item.kcal)} kcal ({item.confidence})
          </ThemedText>
        ))}
        <ThemedText themeColor="textSecondary">
          Total {Math.round(totals.kcal)} kcal, {Math.round(totals.protein_g)} g protein,{' '}
          {Math.round(totals.carbs_g)} g carbs, {Math.round(totals.fat_g)} g fat
        </ThemedText>
      </ThemedView>
    );
  }

  if (draft.kind === 'workout' && draft.workout) {
    return (
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="smallBold">Workout</ThemedText>
        {draft.workout.exercises.map((exercise, index) => (
          <ThemedText key={`${exercise.name}-${index}`}>
            {exercise.name}
            {exercise.sets.length > 0
              ? `: ${exercise.sets
                  .map((set) => `${set.reps ?? '?'} reps${set.weight === null ? '' : ` at ${set.weight} ${set.weight_unit}`}`)
                  .join(', ')}`
              : ' (no sets yet)'}
          </ThemedText>
        ))}
      </ThemedView>
    );
  }

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText>{draft.question ?? 'Could not tell what that was.'}</ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
});
