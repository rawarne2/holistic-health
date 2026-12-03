import { kindOf, type Exercise, type SessionExercise, type SetValues } from '@hh/shared';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ExerciseChoices, ExerciseOption, ExerciseSearch, TextLink } from '@/components/workout/exercise-choices';
import { NextSetRow } from '@/components/workout/next-set-row';
import { SetRow, setLabel } from '@/components/workout/set-row';
import { Spacing } from '@/constants/theme';

/** The exercise's name: the library's, or the AI's for one not picked or not in the library. */
export const exerciseName = (exercise: SessionExercise): string =>
  exercise.ref.type === 'library' ? exercise.ref.exercise.name : exercise.ref.pending.name;

/** "135×10, 155×8, W 95×10", or "—" when there is no last time. */
function lastTimeText(exercise: SessionExercise): string {
  if (exercise.ref.type !== 'library' || !exercise.lastTime?.length) return '—';
  const kind = kindOf(exercise);
  return exercise.lastTime.map((set) => setLabel(set, kind)).join(', ');
}

type Props = {
  exercise: SessionExercise;
  /** An exercise is being picked: picking again waits. */
  busy: boolean;
  onLogSet: (values: SetValues) => void;
  onEditSet: (setKey: string, values: SetValues) => void;
  onRemoveSet: (setKey: string) => void;
  onRemove: () => void;
  onChoose: (exercise: Exercise) => void;
  onNotInLibrary: () => void;
  /** Change exercise: adds the picked exercise to the workout. */
  onAdd: (exercise: Exercise) => void;
};

/** One exercise of the workout: last time, its logged sets, and the next set to log. */
export function ExerciseCard({ exercise, busy, onLogSet, onEditSet, onRemoveSet, onRemove, onChoose, onNotInLibrary, onAdd }: Props) {
  const [changing, setChanging] = useState(false);
  const name = exerciseName(exercise);
  const current = exercise.ref.type === 'library' ? exercise.ref.exercise.id : undefined;
  const others = exercise.candidates.filter((candidate) => candidate.id !== current);

  function add(picked: Exercise) {
    setChanging(false);
    onAdd(picked);
  }

  function confirmRemove() {
    if (exercise.sets.length === 0 && exercise.queued.length === 0) return onRemove();
    Alert.alert(`Remove ${name}?`, 'Its sets will be removed too.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: onRemove },
    ]);
  }

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={styles.header}>
        <ThemedText type="smallBold" style={styles.name}>
          {name}
        </ThemedText>
        <TextLink label="Remove" onPress={confirmRemove} />
      </View>

      {exercise.ref.type === 'choosing' ? (
        <ExerciseChoices
          name={name}
          candidates={exercise.ref.candidates}
          waiting={exercise.queued.length}
          busy={busy}
          onChoose={onChoose}
          onNotInLibrary={onNotInLibrary}
        />
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Last time: {lastTimeText(exercise)}
          </ThemedText>
          {exercise.sets.map((set, index) => (
            <SetRow
              key={set.key}
              exercise={exercise}
              set={set}
              index={index}
              onSave={(values) => onEditSet(set.key, values)}
              onRemove={() => onRemoveSet(set.key)}
            />
          ))}
          <NextSetRow
            // A fresh prefill after each set logged or removed, and once last time is known.
            key={`${exercise.sets.length}:${exercise.ref.type}:${exercise.lastTime?.length ?? 'none'}`}
            exercise={exercise}
            onLog={onLogSet}
          />
          {changing ? (
            <View style={styles.change}>
              <ThemedText type="small" themeColor="textSecondary">
                Picking an exercise adds it to the workout.
              </ThemedText>
              {others.map((candidate) => (
                <ExerciseOption key={candidate.id} exercise={candidate} disabled={busy} onPress={() => add(candidate)} />
              ))}
              <ExerciseSearch busy={busy} onPick={add} excludeId={current} />
              <TextLink label="Cancel" onPress={() => setChanging(false)} />
            </View>
          ) : (
            <TextLink label="Change exercise" onPress={() => setChanging(true)} />
          )}
        </>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  name: { flex: 1 },
  change: { gap: Spacing.two },
});
