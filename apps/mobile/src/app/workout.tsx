import { finishEndTime, isActive, isPlanned, saveWorkoutPayload, type WorkoutAction, type WorkoutState } from '@hh/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useNow } from '@/components/workout/rest-timer';
import { elapsedText, setCount } from '@/components/workout/workout-bar';
import { WorkoutEditor } from '@/components/workout/workout-editor';
import { Spacing } from '@/constants/theme';
import { useWorkout } from '@/ctx/workout';
import { recordWorkoutCaptures, saveWorkout } from '@/lib/workouts';

export default function WorkoutScreen() {
  const queryClient = useQueryClient();
  const { workout, session, dispatch } = useWorkout();
  const navigation = useNavigation();
  const now = useNow();

  // Set synchronously on the Finish tap and held until the save fails: a second save, and any change to the
  // workout being saved, is refused, even before the locked editor is painted.
  const saving = useRef(false);
  const guardedDispatch = (action: WorkoutAction) => {
    if (!saving.current) dispatch(action);
  };

  const save = useMutation({
    // The workout is passed in, so what was saved is what gets recorded on its captures after the clear.
    mutationFn: (snapshot: WorkoutState) => {
      if (!snapshot.startedAt) throw new Error('This workout has no start time.');
      return saveWorkout({
        workoutId: null,
        startedAt: new Date(snapshot.startedAt),
        endedAt: finishEndTime(snapshot, new Date()),
        name: snapshot.name?.trim() || null,
        exercises: saveWorkoutPayload(snapshot),
      });
    },
    // Runs even if the screen is gone: the workout is saved, so its captures are recorded either way.
    onSuccess: (workoutId, snapshot) => {
      void recordWorkoutCaptures(workoutId, snapshot.exercises);
      void queryClient.invalidateQueries({ queryKey: ['workouts'] });
    },
    onError: () => {
      saving.current = false;
    },
  });

  // From the Finish tap until the save fails, the editor is locked and the screen can't be left, so the workout
  // on screen is still the one being saved when the save succeeds.
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!locked) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [locked]);

  function finish() {
    if (saving.current) return;
    saving.current = true;
    setLocked(true);
    // Called only while this screen is mounted, after the screen-wide onSuccess has recorded the captures.
    save.mutate(workout, {
      onSuccess: () => {
        dispatch({ type: 'clear' });
        // Only if this screen is still in front; never pop a screen opened on top of it. Left in place, it
        // unlocks and shows that no workout is running.
        if (navigation.isFocused()) return router.back();
        saving.current = false;
        setLocked(false);
      },
      onError: () => setLocked(false),
    });
  }

  // Close first, then clear, so the screen never shows the empty state on its way out.
  function discard() {
    if (saving.current) return;
    router.back();
    dispatch({ type: 'clear' });
  }

  const active = isActive(workout);
  const planned = isPlanned(workout);
  const sets = setCount(workout);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ gestureEnabled: !locked }} />
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            disabled={locked}
            onPress={() => {
              if (!saving.current) router.back();
            }}
            style={locked ? styles.disabled : null}>
            <ThemedText type="linkPrimary">Close</ThemedText>
          </Pressable>
          {active ? (
            <ThemedText type="small" themeColor="textSecondary">
              {planned ? 'Not started' : elapsedText(workout.startedAt!, now)} · {sets} set{sets === 1 ? '' : 's'}
            </ThemedText>
          ) : null}
        </View>

        {planned && !locked ? (
          <View style={styles.start}>
            <Button
              label="Start"
              icon="play.fill"
              kind="energy"
              onPress={() => guardedDispatch({ type: 'begin', now: new Date().toISOString() })}
            />
          </View>
        ) : null}

        {active ? (
          <WorkoutEditor
            session={session}
            state={workout}
            dispatch={guardedDispatch}
            mode="live"
            onSave={finish}
            onDiscard={discard}
            saving={locked}
            error={save.isError ? save.error.message : null}
          />
        ) : locked ? null : (
          // Opened with no workout running.
          <View style={styles.empty}>
            <ThemedText type="subtitle">No workout running</ThemedText>
            <Button label="Start workout" icon="play.fill" kind="energy" onPress={() => dispatch({ type: 'plan' })} />
          </View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
  },
  start: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three },
  empty: { padding: Spacing.four, gap: Spacing.three },
  disabled: { opacity: 0.5 },
});
