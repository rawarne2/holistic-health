import type { CaptureDraft } from '@hh/shared';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

type Props = {
  draft: CaptureDraft;
};

/**
 * A workout or "unclear" draft from the capture API, shown read-only until workout logging
 * arrives in slice 6. Meals go straight into the tray instead.
 */
export function DraftView({ draft }: Props) {
  if (draft.kind === 'meal') return null;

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
