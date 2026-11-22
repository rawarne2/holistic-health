import { mealTotals, type CaptureDraft } from '@hh/shared';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

type Props = {
  draft: CaptureDraft;
  /** Puts the recognised meal in the tray. Without it, the meal is shown read-only. */
  onAddMeal?: () => void;
  /** False when none of the recognised items can be logged. */
  canAddMeal?: boolean;
  /** True while the tray holds a logged meal being edited, so the items join that meal. */
  addsToEditedMeal?: boolean;
};

/**
 * A draft returned by the capture API. A meal can go to the tray as AI estimates, where you
 * adjust it and log it; workouts and questions are shown read-only for now.
 */
export function DraftView({ draft, onAddMeal, canAddMeal = true, addsToEditedMeal = false }: Props) {
  if (draft.kind === 'meal' && draft.meal) {
    const totals = mealTotals(draft.meal);
    return (
      <View style={styles.stack}>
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
          <ThemedText type="small" themeColor="textSecondary">
            These numbers are AI estimates. You can adjust each item in the tray before logging.
          </ThemedText>
        </ThemedView>
        {onAddMeal ? (
          <>
            <Button label="Add to meal" disabled={!canAddMeal} onPress={onAddMeal} />
            {!canAddMeal ? (
              <ThemedText type="small" themeColor="textSecondary">
                None of these items can be logged. Try another photo or type what you ate.
              </ThemedText>
            ) : addsToEditedMeal ? (
              <ThemedText type="small" themeColor="textSecondary">
                These items will be added to the meal you are editing.
              </ThemedText>
            ) : null}
          </>
        ) : null}
      </View>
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
  stack: { gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
});
