import { canFinish, ExerciseSchema, type Exercise, type LoggedSet, type WorkoutAction, type WorkoutState } from '@hh/shared';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ExerciseCard } from '@/components/workout/exercise-card';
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
  /** The workout is being saved: nothing can change until the save ends. */
  saving?: boolean;
  /** Why the last save failed. */
  error?: string | null;
  /** Shown above the name, such as the date and time of a past workout. */
  leading?: ReactNode;
  /** Which live workout this is (`useWorkout().session`), so beginning a planned workout does not look like a new one. */
  session?: number;
};

/** A workout's name and exercises, with Add exercise, Finish and Discard. Used live and when editing a past workout. */
export function WorkoutEditor({ state, dispatch, mode, onSave, onDiscard, saving = false, error = null, leading = null, session: liveSession = 0 }: Props) {
  const theme = useTheme();
  // Set synchronously on tap, so a quick double tap can't add the same exercise twice while last time loads.
  const pickingRef = useRef(false);
  const [picking, setPicking] = useState(false);
  const locked = saving;
  const busy = picking || locked;

  // Which workout this editor is showing. A pick that finishes after the workout was discarded or replaced is dropped.
  // Not startedAt: it goes from null to a time when a planned workout begins, which is still the same workout.
  const session = state.mode === 'live' ? `live:${liveSession}` : `edit:${state.workoutId}`;
  const currentSession = useRef<string | null>(session);
  useEffect(() => {
    currentSession.current = session;
    return () => {
      currentSession.current = null;
    };
  }, [session]);

  /** Loads the exercise's last time, then hands both to `apply`, unless the workout changed meanwhile. */
  async function pick(exercise: Exercise, apply: (exercise: Exercise, lastTime: LoggedSet[]) => void) {
    if (pickingRef.current || locked) return;
    pickingRef.current = true;
    setPicking(true);
    const startedIn = session;
    // Only the exercise's own fields, without a candidate's score or search's history.
    const picked = ExerciseSchema.parse(exercise);
    let lastTime: LoggedSet[] = [];
    try {
      lastTime = (await lastSets([picked.id], state.workoutId ?? undefined)).get(picked.id) ?? [];
    } catch {
      // Last time is only a prefill: add the exercise without it rather than not at all.
    }
    pickingRef.current = false;
    setPicking(false);
    if (currentSession.current === startedIn) apply(picked, lastTime);
  }

  function openPicker(exerciseKey?: string) {
    router.push({
      pathname: '/add-exercise',
      params: exerciseKey ? { target: mode, exerciseKey } : { target: mode },
    });
  }

  function confirmDiscard() {
    Alert.alert(
      mode === 'live' ? 'Discard this workout?' : 'Discard your changes?',
      mode === 'live' ? 'Its sets will not be saved.' : 'The workout stays as it was.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => {
            // End the session now, before the clear, so a pick resolving in this same turn is dropped.
            currentSession.current = null;
            onDiscard();
          },
        },
      ],
    );
  }

  const stillChoosing = state.exercises.some((exercise) => exercise.ref.type === 'choosing');
  const finishable = canFinish(state);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {leading}
        <TextInput
          editable={!locked}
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
            busy={busy}
            locked={locked}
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
            onReplace={(replacement) =>
              void pick(replacement, (picked, lastTime) =>
                dispatch({ type: 'replaceExercise', exerciseKey: exercise.key, exercise: picked, lastTime }),
              )
            }
            onOpenPicker={() => openPicker(exercise.key)}
          />
        ))}

        <Button label="Add exercise" icon="plus" kind="secondary" disabled={busy} onPress={() => openPicker()} />

        {error ? <ThemedText themeColor="danger">{error}</ThemedText> : null}
        {stillChoosing ? (
          <ThemedText type="small" themeColor="textSecondary">
            Pick an exercise for each one with choices before finishing.
          </ThemedText>
        ) : null}
        <Button
          label={saving ? 'Saving…' : mode === 'live' ? 'Finish' : 'Save'}
          disabled={!finishable || busy}
          onPress={onSave}
        />
        <Button label={mode === 'live' ? 'Discard workout' : 'Discard changes'} kind="destructive" disabled={locked} onPress={confirmDiscard} />
      </ScrollView>
      {mode === 'live' ? <RestTimer state={state} dispatch={dispatch} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  name: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16, fontWeight: '600' },
});
