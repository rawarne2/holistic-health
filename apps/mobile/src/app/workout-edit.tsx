import { saveWorkoutPayload, workoutReducer, type WorkoutState } from '@hh/shared';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WorkoutEditor } from '@/components/workout/workout-editor';
import { Spacing } from '@/constants/theme';
import { newWorkoutKey } from '@/ctx/workout';
import { registerEditWorkout } from '@/lib/edit-workout';
import { deleteWorkout, recordWorkoutCaptures, saveWorkout, workoutById, type LoggedWorkout } from '@/lib/workouts';

// The database rejects a start more than a minute ahead, so the screen does too, before the save.
const FUTURE_GRACE_MS = 60_000;
const MAX_COUNTDOWN_MS = (23 * 60 + 59) * 60_000;

function freshEdit(now = new Date()): WorkoutState {
  const started = new Date(now);
  started.setDate(started.getDate() - 1);
  started.setSeconds(0, 0);
  return {
    mode: 'edit',
    workoutId: null,
    startedAt: started.toISOString(),
    endedAt: new Date(started.getTime() + 60 * 60_000).toISOString(),
    name: null,
    exercises: [],
    rest: null,
  };
}

function toEditState(workout: LoggedWorkout): WorkoutState {
  return {
    mode: 'edit',
    workoutId: workout.id,
    startedAt: workout.started_at,
    endedAt: workout.ended_at,
    name: workout.name,
    rest: null,
    exercises: workout.exercises.map(({ exercise, sets }) => ({
      key: newWorkoutKey(),
      ref: { type: 'library', exercise },
      sets,
      queued: [],
      lastTime: null,
      candidates: [],
      captureId: null,
    })),
  };
}

function durationText(startedAt: string, endedAt: string): string {
  const minutes = Math.max(0, Math.floor((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export default function WorkoutEditScreen() {
  const queryClient = useQueryClient();
  const { id: rawId } = useLocalSearchParams<{ id?: string }>();
  const id = typeof rawId === 'string' && rawId.length > 0 ? rawId : null;
  const existing = useQuery({
    queryKey: ['workouts', 'one', id],
    queryFn: () => workoutById(id!),
    enabled: id !== null,
  });

  const [state, dispatch] = useReducer(workoutReducer, undefined, freshEdit);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [ready, setReady] = useState(id === null);
  const [timeError, setTimeError] = useState<string | null>(null);
  const saving = useRef(false);
  // The countdown picker can report a value on its own when it mounts, which is after a saved
  // workout has loaded. Drop that first event so opening the workout keeps its duration.
  const skipPickerMount = useRef(true);

  useEffect(() => {
    if (!id || !existing.data || ready) return;
    dispatch({ type: 'openForEdit', state: toEditState(existing.data) });
    setReady(true);
  }, [id, existing.data, ready]);

  useEffect(() => {
    if (!ready) return;
    registerEditWorkout({ dispatch, getState: () => stateRef.current });
    return () => registerEditWorkout(null);
  }, [ready]);

  const save = useMutation({
    mutationFn: (snapshot: WorkoutState) => {
      if (!snapshot.startedAt || !snapshot.endedAt) throw new Error('This workout needs a start and an end.');
      return saveWorkout({
        workoutId: id,
        startedAt: new Date(snapshot.startedAt),
        endedAt: new Date(snapshot.endedAt),
        name: snapshot.name?.trim() || null,
        exercises: saveWorkoutPayload(snapshot),
      });
    },
    onSuccess: (workoutId, snapshot) => {
      void recordWorkoutCaptures(workoutId, snapshot.exercises);
      void queryClient.invalidateQueries({ queryKey: ['workouts'] });
      void queryClient.invalidateQueries({ queryKey: ['exercises'] });
    },
    onError: () => {
      saving.current = false;
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteWorkout(id!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workouts'] });
      router.back();
    },
  });

  function updateTimes(startedAt: Date, endedAt: Date) {
    const nextStart = startedAt.toISOString();
    const nextEnd = endedAt.toISOString();
    if (nextStart === state.startedAt && nextEnd === state.endedAt) return;
    setTimeError(null);
    dispatch({ type: 'setTimes', startedAt: nextStart, endedAt: nextEnd });
  }

  function saveNow() {
    if (saving.current || !state.startedAt || !state.endedAt) return;
    const started = new Date(state.startedAt);
    const ended = new Date(state.endedAt);
    if (started.getTime() > Date.now() + FUTURE_GRACE_MS) {
      setTimeError("The start time can't be in the future.");
      return;
    }
    if (ended.getTime() < started.getTime()) {
      setTimeError("The workout can't end before it starts.");
      return;
    }
    setTimeError(null);
    saving.current = true;
    save.mutate(state, { onSuccess: () => router.back() });
  }

  function confirmDelete() {
    Alert.alert('Delete this workout?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate() },
    ]);
  }

  const busy = save.isPending || remove.isPending;
  const started = state.startedAt ? new Date(state.startedAt) : null;
  const duration = started && state.endedAt ? Math.max(0, new Date(state.endedAt).getTime() - started.getTime()) : 0;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}>
            <ThemedText type="linkPrimary">Close</ThemedText>
          </Pressable>
          {id ? (
            <Pressable accessibilityRole="button" disabled={busy} onPress={confirmDelete} style={busy ? styles.disabled : null}>
              <ThemedText type="linkPrimary">Delete</ThemedText>
            </Pressable>
          ) : null}
        </View>

        {id && existing.isPending ? <ThemedText style={styles.note}>Loading…</ThemedText> : null}
        {id && existing.isError ? <ThemedText style={styles.error}>{existing.error.message}</ThemedText> : null}
        {id && existing.isSuccess && !existing.data ? <ThemedText style={styles.note}>That workout was deleted.</ThemedText> : null}
        {remove.isError ? <ThemedText style={styles.error}>{remove.error.message}</ThemedText> : null}

        {ready && started ? (
          <WorkoutEditor
            state={state}
            dispatch={dispatch}
            mode="edit"
            onSave={saveNow}
            onDiscard={() => router.back()}
            saving={save.isPending}
            error={timeError ?? (save.isError ? save.error.message : null)}
            leading={
              <View style={styles.times}>
                <ThemedText type="subtitle">{id ? 'Edit workout' : 'Log a past workout'}</ThemedText>
                {/* iOS only for now: Android needs DateTimePickerAndroid.open before Android ships. */}
                <View style={styles.block}>
                  <ThemedText type="smallBold">Date</ThemedText>
                  <DateTimePicker
                    value={started}
                    mode="date"
                    display="spinner"
                    maximumDate={new Date()}
                    onChange={(_, date) => {
                      if (!date || !state.endedAt) return;
                      const next = new Date(started);
                      next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
                      updateTimes(next, new Date(next.getTime() + duration));
                    }}
                  />
                </View>
                <View style={styles.block}>
                  <ThemedText type="smallBold">Start time</ThemedText>
                  <DateTimePicker
                    value={started}
                    mode="time"
                    display="spinner"
                    onChange={(_, date) => {
                      if (!date || !state.endedAt) return;
                      const next = new Date(started);
                      next.setHours(date.getHours(), date.getMinutes(), 0, 0);
                      updateTimes(next, new Date(next.getTime() + duration));
                    }}
                  />
                </View>
                <View style={styles.block}>
                  <ThemedText type="smallBold">Duration · {state.endedAt ? durationText(state.startedAt!, state.endedAt) : ''}</ThemedText>
                  <DateTimePicker
                    value={new Date(Math.min(duration, MAX_COUNTDOWN_MS))}
                    mode="countdown"
                    display="spinner"
                    // Offset 0 makes the countdown's hours and minutes line up with UTC on the date we pass.
                    timeZoneOffsetInMinutes={0}
                    onChange={(_, date) => {
                      if (skipPickerMount.current) {
                        skipPickerMount.current = false;
                        return;
                      }
                      if (!date) return;
                      const next = (date.getUTCHours() * 60 + date.getUTCMinutes()) * 60_000;
                      if (Math.abs(next - duration) < 30_000) return;
                      updateTimes(started, new Date(started.getTime() + next));
                    }}
                  />
                </View>
              </View>
            }
          />
        ) : null}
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
  times: { gap: Spacing.three },
  block: { gap: Spacing.two, alignItems: 'flex-start' },
  note: { padding: Spacing.four },
  error: { color: '#D92D20', paddingHorizontal: Spacing.four },
  disabled: { opacity: 0.5 },
});
