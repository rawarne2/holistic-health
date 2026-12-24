import { kindOf, plannedSetsText, type Exercise, type SessionExercise, type SetValues } from '@hh/shared';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ExerciseChoices, ExerciseOption, TextLink } from '@/components/workout/exercise-choices';
import { NextSetRow } from '@/components/workout/next-set-row';
import { SetRow, setLabel } from '@/components/workout/set-row';
import { Radius, Spacing } from '@/constants/theme';
import { displayName } from '@/lib/exercise-name';

/** The exercise's name: the library's, or the AI's for one not picked or not in the library. */
export const exerciseName = (exercise: SessionExercise): string =>
  displayName(exercise.ref.type === 'library' ? exercise.ref.exercise.name : exercise.ref.pending.name);

/** "135×10, 155×8, W 95×10", or "—" when there is no last time. */
function lastTimeText(exercise: SessionExercise): string {
  if (exercise.ref.type !== 'library' || !exercise.lastTime?.length) return '—';
  const kind = kindOf(exercise);
  const labels = exercise.lastTime.map((set) => setLabel(set, kind));
  // Four identical sets read better as "4 sets of 25 reps" than as the same label four times.
  if (labels.length > 1 && labels.every((label) => label === labels[0])) return `${labels.length} sets of ${labels[0]}`;
  return labels.join(', ');
}

type Props = {
  exercise: SessionExercise;
  /** An exercise is being picked: picking again waits. */
  busy: boolean;
  /** The workout is being saved: nothing on the card can change. */
  locked: boolean;
  onLogSet: (values: SetValues) => void;
  onEditSet: (setKey: string, values: SetValues) => void;
  onRemoveSet: (setKey: string) => void;
  onRemove: () => void;
  onChoose: (exercise: Exercise) => void;
  onNotInLibrary: () => void;
  /** Change exercise: the picked exercise takes this one's place, keeping its sets. */
  onReplace: (exercise: Exercise) => void;
  /** Opens the exercise picker for this exercise (search, recents, or create). */
  onOpenPicker: () => void;
};

/** One exercise of the workout: its plan, last time, its logged sets, and the next set to log. */
export function ExerciseCard({
  exercise,
  busy,
  locked,
  onLogSet,
  onEditSet,
  onRemoveSet,
  onRemove,
  onChoose,
  onNotInLibrary,
  onReplace,
  onOpenPicker,
}: Props) {
  const [changing, setChanging] = useState(false);
  const name = exerciseName(exercise);
  const current = exercise.ref.type === 'library' ? exercise.ref.exercise.id : undefined;
  const others = exercise.candidates.filter((candidate) => candidate.id !== current);

  function replace(picked: Exercise) {
    setChanging(false);
    onReplace(picked);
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
        <ThemedText type="heading" style={styles.name}>
          {name}
        </ThemedText>
        <IconButton icon={{ ios: 'trash', android: 'delete', web: 'delete' }} label={`Remove ${name}`} disabled={locked} onPress={confirmRemove} />
      </View>

      {exercise.ref.type === 'choosing' ? (
        <ExerciseChoices
          name={name}
          candidates={exercise.ref.candidates}
          waiting={exercise.queued.length}
          busy={busy}
          onChoose={onChoose}
          onNotInLibrary={onNotInLibrary}
          onSearch={onOpenPicker}
        />
      ) : (
        <>
          {exercise.plan ? (
            <ThemedText type="small" themeColor="textSecondary">
              Plan: {plannedSetsText(exercise.plan, kindOf(exercise))}
            </ThemedText>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary">
            Last time: {lastTimeText(exercise)}
          </ThemedText>
          {exercise.sets.map((set, index) => (
            <SetRow
              key={set.key}
              exercise={exercise}
              set={set}
              index={index}
              disabled={locked}
              onSave={(values) => onEditSet(set.key, values)}
              onRemove={() => onRemoveSet(set.key)}
            />
          ))}
          <NextSetRow
            // A fresh row after each set logged or removed, and for a different exercise.
            key={`${exercise.sets.length}:${exercise.ref.type === 'library' ? exercise.ref.exercise.id : exercise.ref.type}`}
            exercise={exercise}
            disabled={locked}
            onLog={onLogSet}
          />
          {changing ? (
            <View style={styles.change}>
              <ThemedText type="small" themeColor="textSecondary">
                Pick the exercise you did. Its sets stay.
              </ThemedText>
              {others.map((candidate) => (
                <ExerciseOption key={candidate.id} exercise={candidate} disabled={busy} onPress={() => replace(candidate)} />
              ))}
              <TextLink label="Search or create" disabled={locked || busy} onPress={onOpenPicker} />
              <TextLink label="Cancel" disabled={locked} onPress={() => setChanging(false)} />
            </View>
          ) : (
            <TextLink
              label="Change exercise"
              disabled={locked}
              onPress={() => {
                if (others.length === 0) onOpenPicker();
                else setChanging(true);
              }}
            />
          )}
        </>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  name: { flex: 1 },
  change: { gap: Spacing.two },
});
