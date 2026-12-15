import { saveWorkoutPayload, workoutReducer, type WorkoutState } from '@hh/shared';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WorkoutEditor } from '@/components/workout/workout-editor';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { newWorkoutKey } from '@/ctx/workout';
import { dayFromKey, pastWorkoutStart } from '@/lib/day';
import { registerEditWorkout } from '@/lib/edit-workout';
import { deleteWorkout, recordWorkoutCaptures, saveWorkout, workoutById, type LoggedWorkout } from '@/lib/workouts';

// The database rejects a start more than a minute ahead, so the screen does too, before the save.
const FUTURE_GRACE_MS = 60_000;
const MAX_DURATION_MS = (23 * 60 + 59) * 60_000;

/** A new past workout, one hour long: on `day` (see `pastWorkoutStart`), or with no day, yesterday at the current time. */
function freshEdit(day: Date | null, now = new Date()): WorkoutState {
  let started: Date;
  if (day) started = pastWorkoutStart(day, now);
  else {
    started = new Date(now);
    started.setDate(started.getDate() - 1);
    started.setSeconds(0, 0);
  }
  return {
    mode: 'edit',
    workoutId: null,
    startedAt: started.toISOString(),
    endedAt: new Date(started.getTime() + 60 * 60_000).toISOString(),
    name: null,
    exercises: [],
    rest: null,
    planned: false,
  };
}

/** The day a `date` param names (a day key such as "2026-12-08"), or null when it is missing or not a day. */
function dayParam(date: string | string[] | undefined): Date | null {
  if (typeof date !== 'string') return null;
  try {
    return dayFromKey(date);
  } catch {
    return null;
  }
}

function toEditState(workout: LoggedWorkout): WorkoutState {
  return {
    mode: 'edit',
    workoutId: workout.id,
    startedAt: workout.started_at,
    endedAt: workout.ended_at,
    name: workout.name,
    rest: null,
    planned: false,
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
  // `date` (a past day's Add to) fills in a new workout's day; an existing workout (`id`) keeps its own.
  const { id: rawId, date } = useLocalSearchParams<{ id?: string; date?: string }>();
  const id = typeof rawId === 'string' && rawId.length > 0 ? rawId : null;
  const existing = useQuery({
    queryKey: ['workouts', 'one', id],
    queryFn: () => workoutById(id!),
    enabled: id !== null,
  });

  const [state, dispatch] = useReducer(workoutReducer, date, (param) => freshEdit(dayParam(param)));
  const stateRef = useRef(state);
  stateRef.current = state;
  const [ready, setReady] = useState(id === null);
  const [timeError, setTimeError] = useState<string | null>(null);
  const saving = useRef(false);
  const [openPicker, setOpenPicker] = useState<'date' | 'time' | 'duration' | null>(null);
  function togglePicker(picker: 'date' | 'time' | 'duration') {
    setOpenPicker((current) => (current === picker ? null : picker));
  }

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
              <ThemedText type="linkPrimary" themeColor="danger">
                Delete
              </ThemedText>
            </Pressable>
          ) : null}
        </View>

        {id && existing.isPending ? <ThemedText style={styles.note}>Loading…</ThemedText> : null}
        {id && existing.isError ? <ThemedText themeColor="danger" style={styles.error}>{existing.error.message}</ThemedText> : null}
        {id && existing.isSuccess && !existing.data ? <ThemedText style={styles.note}>That workout was deleted.</ThemedText> : null}
        {remove.isError ? <ThemedText themeColor="danger" style={styles.error}>{remove.error.message}</ThemedText> : null}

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
                {/* One row per value; tapping a row opens its wheel under it, one at a time, like iOS Calendar. */}
                <ThemedView type="backgroundElement" style={styles.timeCard}>
                  <TimeRow
                    label="Date"
                    value={started.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                    open={openPicker === 'date'}
                    onPress={() => togglePicker('date')}
                  />
                  {openPicker === 'date' ? (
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
                  ) : null}
                  <TimeRow
                    label="Start time"
                    value={started.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    open={openPicker === 'time'}
                    onPress={() => togglePicker('time')}
                    divided
                  />
                  {openPicker === 'time' ? (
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
                  ) : null}
                  <TimeRow
                    label="Duration"
                    value={state.endedAt ? durationText(state.startedAt!, state.endedAt) : ''}
                    open={openPicker === 'duration'}
                    onPress={() => togglePicker('duration')}
                    divided
                  />
                  {openPicker === 'duration' ? (
                    // Not iOS's countdown wheel: it ignores the value it is given and always opens at 1 minute.
                    <DurationFields
                      ms={duration}
                      onChange={(next) => updateTimes(started, new Date(started.getTime() + Math.min(next, MAX_DURATION_MS)))}
                    />
                  ) : null}
                </ThemedView>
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
  timeCard: { borderRadius: Radius.card, paddingHorizontal: Spacing.three },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  durationRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingBottom: Spacing.three },
  durationInput: { width: 64, height: 44, borderRadius: Radius.control, paddingHorizontal: Spacing.three, fontSize: 17, textAlign: 'center', fontVariant: ['tabular-nums'] },
  note: { padding: Spacing.four },
  error: { paddingHorizontal: Spacing.four },
  disabled: { opacity: 0.5 },
});

type TimeRowProps = { label: string; value: string; open: boolean; onPress: () => void; divided?: boolean };

/** A row in the time card: its name, and its value, which opens the wheel to change it. */
function TimeRow({ label, value, open, onPress, divided = false }: TimeRowProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      accessibilityHint={open ? 'Closes the picker' : 'Opens a picker to change it'}
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      style={[styles.timeRow, divided ? [styles.divided, { borderTopColor: theme.separator }] : null]}>
      <ThemedText>{label}</ThemedText>
      <ThemedText type="smallBold" themeColor={open ? 'accent' : undefined} style={{ fontSize: 16 }}>
        {value}
      </ThemedText>
    </Pressable>
  );
}

/** Hours and minutes typed into two small fields. Each keystroke updates the workout's end time. */
function DurationFields({ ms, onChange }: { ms: number; onChange: (ms: number) => void }) {
  const theme = useTheme();
  const total = Math.round(ms / 60_000);
  const [hours, setHours] = useState(String(Math.floor(total / 60)));
  const [minutes, setMinutes] = useState(String(total % 60));
  function update(nextHours: string, nextMinutes: string) {
    setHours(nextHours);
    setMinutes(nextMinutes);
    const h = Number.parseInt(nextHours, 10) || 0;
    const m = Number.parseInt(nextMinutes, 10) || 0;
    onChange((h * 60 + m) * 60_000);
  }
  // "0 h 94 min" is fine to type; leaving the field shows it as "1 h 34 min".
  function tidy() {
    const minutesTotal = (Number.parseInt(hours, 10) || 0) * 60 + (Number.parseInt(minutes, 10) || 0);
    setHours(String(Math.floor(minutesTotal / 60)));
    setMinutes(String(minutesTotal % 60));
  }
  const field = [styles.durationInput, { color: theme.text, backgroundColor: theme.backgroundSelected }];
  return (
    <View style={styles.durationRow}>
      <TextInput
        style={field}
        value={hours}
        onChangeText={(text) => update(text.replace(/\D/g, '').slice(0, 2), minutes)}
        keyboardType="number-pad"
        selectTextOnFocus
        onBlur={tidy}
        accessibilityLabel="Hours"
      />
      <ThemedText themeColor="textSecondary">h</ThemedText>
      <TextInput
        style={field}
        value={minutes}
        onChangeText={(text) => update(hours, text.replace(/\D/g, '').slice(0, 2))}
        keyboardType="number-pad"
        selectTextOnFocus
        onBlur={tidy}
        accessibilityLabel="Minutes"
      />
      <ThemedText themeColor="textSecondary">min</ThemedText>
    </View>
  );
}
