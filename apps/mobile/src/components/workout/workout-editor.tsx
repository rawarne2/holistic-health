import { canFinish, ExerciseSchema, type Exercise, type LoggedSet, type WorkoutAction, type WorkoutState } from '@hh/shared';
import { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ExerciseCard } from '@/components/workout/exercise-card';
import { ExerciseSearch, TextLink } from '@/components/workout/exercise-choices';
import { RestTimer } from '@/components/workout/rest-timer';
import { workoutTitle } from '@/components/workout/workout-bar';
import { Spacing } from '@/constants/theme';
import { newWorkoutKey } from '@/ctx/workout';
import { useTheme } from '@/hooks/use-theme';
import { lastSets } from '@/lib/workouts';

type Props = {
  state: WorkoutState;
  dispatch: (action: WorkoutAction) => void;
  mode: 'live' | 'edit';
  /** Finish (live) or Save (edit). Only offered when the workout can be finished. */
  onSave: () => void;
  /** Called after the person confirms. */
  onDiscard: () => void;
  saving?: boolean;
  /** Why the last save failed. */
  error?: string | null;
};

/** A workout's name and exercises, with Add exercise, Finish and Discard. Used live and when editing a past workout. */
export function WorkoutEditor({ state, dispatch, mode, onSave, onDiscard, saving = false, error = null }: Props) {
  const theme = useTheme();
  const [adding, setAdding] = useState(false);
  // Set synchronously on tap, so a quick double tap can't add the same exercise twice while last time loads.
  const pickingRef = useRef(false);
  const [picking, setPicking] = useState(false);

  /** Loads the exercise's last time, then hands both to `apply`. */
  async function pick(exercise: Exercise, apply: (exercise: Exercise, lastTime: LoggedSet[]) => void) {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setPicking(true);
    // Only the exercise's own fields, without a candidate's score or search's history.
    const picked = ExerciseSchema.parse(exercise);
    let lastTime: LoggedSet[] = [];
    try {
      lastTime = (await lastSets([picked.id], state.workoutId ?? undefined)).get(picked.id) ?? [];
    } catch {
      // Last time is only a prefill: add the exercise without it rather than not at all.
    }
    apply(picked, lastTime);
    pickingRef.current = false;
    setPicking(false);
  }

  const add = (exercise: Exercise) => {
    setAdding(false);
    void pick(exercise, (picked, lastTime) => dispatch({ type: 'addExercise', exercise: picked, lastTime, key: newWorkoutKey() }));
  };

  function confirmDiscard() {
    Alert.alert(
      mode === 'live' ? 'Discard this workout?' : 'Discard your changes?',
      mode === 'live' ? 'Its sets will not be saved.' : 'The workout stays as it was.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: onDiscard },
      ],
    );
  }

  const stillChoosing = state.exercises.some((exercise) => exercise.ref.type === 'choosing');
  const finishable = canFinish(state);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <TextInput
          style={[styles.name, { color: theme.text, backgroundColor: theme.backgroundElement }]}
          value={state.name ?? ''}
          onChangeText={(name) => dispatch({ type: 'setName', name: name === '' ? null : name })}
          placeholder={workoutTitle({ ...state, name: null })}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="Workout name"
          maxLength={100}
        />

        {state.exercises.length === 0 ? <ThemedText themeColor="textSecondary">No exercises yet.</ThemedText> : null}

        {state.exercises.map((exercise) => (
          <ExerciseCard
            key={exercise.key}
            exercise={exercise}
            busy={picking}
            onLogSet={(values) =>
              dispatch({ type: 'logSet', exerciseKey: exercise.key, values, key: newWorkoutKey(), now: new Date().toISOString() })
            }
            onEditSet={(setKey, values) => dispatch({ type: 'editSet', exerciseKey: exercise.key, setKey, values })}
            onRemoveSet={(setKey) => dispatch({ type: 'removeSet', exerciseKey: exercise.key, setKey })}
            onRemove={() => dispatch({ type: 'removeExercise', exerciseKey: exercise.key })}
            onChoose={(chosen) =>
              void pick(chosen, (picked, lastTime) =>
                dispatch({ type: 'choose', exerciseKey: exercise.key, exercise: picked, lastTime, now: new Date().toISOString() }),
              )
            }
            onNotInLibrary={() => dispatch({ type: 'notInLibrary', exerciseKey: exercise.key, now: new Date().toISOString() })}
            onAdd={add}
          />
        ))}

        {adding ? (
          <ThemedView type="backgroundElement" style={styles.adding}>
            <ThemedText type="smallBold">Add exercise</ThemedText>
            <ExerciseSearch busy={picking} onPick={add} />
            <TextLink label="Cancel" onPress={() => setAdding(false)} />
          </ThemedView>
        ) : (
          <Button label="Add exercise" kind="secondary" disabled={picking} onPress={() => setAdding(true)} />
        )}

        {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}
        {stillChoosing ? (
          <ThemedText type="small" themeColor="textSecondary">
            Pick an exercise for each one with choices before finishing.
          </ThemedText>
        ) : null}
        <Button
          label={saving ? 'Saving…' : mode === 'live' ? 'Finish' : 'Save'}
          disabled={!finishable || saving || picking}
          onPress={onSave}
        />
        <Button label={mode === 'live' ? 'Discard workout' : 'Discard changes'} kind="secondary" disabled={saving} onPress={confirmDiscard} />
      </ScrollView>
      {mode === 'live' ? <RestTimer state={state} dispatch={dispatch} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  name: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16, fontWeight: '600' },
  adding: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  error: { color: '#D92D20' },
});
