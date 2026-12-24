import {
  EXERCISE_KINDS,
  ExerciseSchema,
  groupOf,
  isActive,
  isGroupId,
  sessionFromCapture,
  type CaptureResponse,
  type Exercise,
  type ExerciseKind,
  type LoggedSet,
  type MuscleId,
  type WorkoutAction,
  type WorkoutState,
} from '@hh/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { EquipmentFilterBar } from '@/components/workout/equipment-filter';
import { ExerciseOption } from '@/components/workout/exercise-choices';
import { MusclePicker } from '@/components/workout/muscle-picker';
import { Spacing } from '@/constants/theme';
import { newWorkoutKey, useWorkout } from '@/ctx/workout';
import { useTheme } from '@/hooks/use-theme';
import { postCapture } from '@/lib/api';
import { editWorkout } from '@/lib/edit-workout';
import { equipmentValues, NO_EQUIPMENT_FILTER, type EquipmentFilter } from '@/lib/equipment';
import { createExercise, recentExercises, searchExercises } from '@/lib/exercises';
import { prepareImage } from '@/lib/image';
import { planPicker } from '@/lib/plan-picker';
import { useDebounced } from '@/lib/use-debounced';
import { lastSets } from '@/lib/workouts';

const MIN_QUERY_LENGTH = 2;
const MAX_SECONDARY = 4;

const KIND_LABELS: Record<ExerciseKind, string> = {
  weight_reps: 'Weights',
  bodyweight: 'Bodyweight',
  hold: 'Hold',
  cardio: 'Cardio',
};

/** A group and a detailed muscle of that group cannot both be stored. Two detailed muscles of one group can. */
function conflicts(a: MuscleId, b: MuscleId): boolean {
  if (a === b) return true;
  return groupOf(a) === groupOf(b) && (isGroupId(a) || isGroupId(b));
}

export default function AddExerciseScreen() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ target?: string; exerciseKey?: string }>();
  const target = params.target === 'edit' || params.target === 'plan' ? params.target : 'live';
  const exerciseKey = typeof params.exerciseKey === 'string' && params.exerciseKey.length > 0 ? params.exerciseKey : undefined;
  const { workout, session: workoutSession, dispatch } = useWorkout();
  const liveRef = useRef(workout);
  liveRef.current = workout;
  // The live workout this screen was opened for. A result must not land on a workout that has since been replaced.
  // Its session, not its start time: a planned workout has none yet, and beginning one is not replacing it.
  const liveSession = useRef(workoutSession);
  const liveSessionNow = useRef(workoutSession);
  liveSessionNow.current = workoutSession;

  const [text, setText] = useState('');
  const [searchText, setSearchText] = useState('');
  const query = useDebounced(searchText.trim(), 250);
  const [equipment, setEquipment] = useState<EquipmentFilter>(NO_EQUIPMENT_FILTER);
  const equipmentIn = equipmentValues(equipment);
  // A filter on its own browses that equipment, so it counts as searching even with nothing typed.
  const searching = query.length >= MIN_QUERY_LENGTH || equipmentIn !== null;

  const [name, setName] = useState('');
  const [kind, setKind] = useState<ExerciseKind>('weight_reps');
  const [main, setMain] = useState<MuscleId | null>(null);
  const [secondary, setSecondary] = useState<MuscleId[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);

  const [photoError, setPhotoError] = useState<string | null>(null);
  const [captureMessage, setCaptureMessage] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [picking, setPicking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [captureIsError, setCaptureIsError] = useState(false);

  // Set when the screen closes, so a capture that finishes after you left is not applied.
  const abandoned = useRef(false);
  // Bumped to drop an in-flight capture (Cancel, or leaving). Same rule as the food capture screen.
  const active = useRef(0);
  const sending = useRef(false);
  const pickingRef = useRef(false);

  useEffect(() => {
    abandoned.current = false;
    return () => {
      abandoned.current = true;
      active.current += 1;
    };
  }, []);

  const results = useQuery({
    queryKey: ['exercises', 'search', query.length >= MIN_QUERY_LENGTH ? query : '', equipmentIn],
    queryFn: () => searchExercises(query.length >= MIN_QUERY_LENGTH ? query : '', equipmentIn),
    enabled: searching,
    placeholderData: keepPreviousData,
  });
  const recents = useQuery({
    queryKey: ['exercises', 'recent'],
    queryFn: recentExercises,
    enabled: !searching,
  });

  const session = target === 'edit' ? (editWorkout()?.getState() ?? null) : workout;
  const current = exerciseKey ? session?.exercises.find((exercise) => exercise.key === exerciseKey) : undefined;
  const excludeId = current?.ref.type === 'library' ? current.ref.exercise.id : undefined;
  const found = (searching ? (results.data ?? []) : []).filter((exercise) => exercise.id !== excludeId);
  const recent = (recents.data ?? []).filter((exercise) => exercise.id !== excludeId);

  function currentState(): WorkoutState | null {
    if (target === 'edit') {
      const edit = editWorkout();
      if (!edit) return null;
      const state = edit.getState();
      return state.mode === 'edit' ? state : null;
    }
    const live = liveRef.current;
    if (!isActive(live) || liveSessionNow.current !== liveSession.current) return null;
    return live;
  }

  function dispatchTo(action: WorkoutAction): boolean {
    if (target === 'edit') {
      const edit = editWorkout();
      if (!edit || edit.getState().mode !== 'edit') return false;
      edit.dispatch(action);
      return true;
    }
    const live = liveRef.current;
    if (!isActive(live) || liveSessionNow.current !== liveSession.current) return false;
    dispatch(action);
    return true;
  }

  function close() {
    abandoned.current = true;
    active.current += 1;
    router.back();
  }

  function cancelCapture() {
    active.current += 1;
    sending.current = false;
    setWaiting(false);
  }

  /** Hands the exercise to the plan day being edited. It has no last time, and no sets to keep. */
  function commitToPlan(exercise: Exercise) {
    // A second tap while the screen is closing must not add it twice.
    if (abandoned.current) return;
    const picker = planPicker();
    if (!picker) {
      setCaptureIsError(true);
      setCaptureMessage('That day is no longer open.');
      return;
    }
    picker(ExerciseSchema.parse(exercise));
    close();
  }

  /** `choose` only resolves an exercise that is still choosing. Change exercise keeps the logged sets. */
  async function commit(exercise: Exercise) {
    if (target === 'plan') return commitToPlan(exercise);
    cancelCapture();
    const before = currentState();
    if (!before) {
      setCaptureIsError(true);
      setCaptureMessage('This workout is no longer open.');
      return;
    }
    const picked = ExerciseSchema.parse(exercise);
    let lastTime: LoggedSet[] = [];
    try {
      lastTime = (await lastSets([picked.id], before.workoutId ?? undefined)).get(picked.id) ?? [];
    } catch {
      // Last time is only a prefill.
    }
    if (abandoned.current) return;
    const latest = currentState();
    if (!latest) {
      setCaptureIsError(true);
      setCaptureMessage('This workout is no longer open.');
      return;
    }
    let action: WorkoutAction;
    if (exerciseKey) {
      const targetExercise = latest.exercises.find((item) => item.key === exerciseKey);
      if (!targetExercise) {
        setCaptureIsError(true);
        setCaptureMessage('That exercise is no longer in the workout.');
        return;
      }
      action =
        targetExercise.ref.type === 'choosing'
          ? { type: 'choose', exerciseKey, exercise: picked, lastTime, now: new Date().toISOString() }
          : { type: 'replaceExercise', exerciseKey, exercise: picked, lastTime };
    } else {
      action = { type: 'addExercise', exercise: picked, lastTime, key: newWorkoutKey() };
    }
    if (dispatchTo(action)) router.back();
    else {
      setCaptureIsError(true);
      setCaptureMessage('This workout is no longer open.');
    }
  }

  function pick(exercise: Exercise) {
    if (pickingRef.current || sending.current) return;
    pickingRef.current = true;
    setPicking(true);
    void commit(exercise)
      .catch((error: unknown) => {
        if (abandoned.current) return;
        setCaptureIsError(true);
        setCaptureMessage(error instanceof Error ? error.message : 'Could not add that exercise.');
      })
      .finally(() => {
        pickingRef.current = false;
        setPicking(false);
      });
  }

  function applyCapture(response: CaptureResponse) {
    const draft = response.draft;
    if (draft.kind !== 'workout' || !draft.workout || draft.workout.exercises.length === 0) {
      setCaptureIsError(false);
      setCaptureMessage(draft.question?.trim() || 'No exercises found. Try describing what you did.');
      return;
    }
    const items = sessionFromCapture(draft.workout, response.exercise_matches, response.capture_id, newWorkoutKey, new Date());
    if (items.length === 0) {
      setCaptureIsError(false);
      setCaptureMessage('No exercises found. Try describing what you did.');
      return;
    }
    if (dispatchTo({ type: 'addFromCapture', items })) router.back();
    else {
      setCaptureIsError(true);
      setCaptureMessage('This workout is no longer open.');
    }
  }

  function runCapture(body: { text: string; mode: 'workout' } | { image: Awaited<ReturnType<typeof prepareImage>>; mode: 'workout' }) {
    if (sending.current || pickingRef.current) return;
    sending.current = true;
    const token = ++active.current;
    setWaiting(true);
    setPhotoError(null);
    setCaptureIsError(false);
    setCaptureMessage(null);
    Keyboard.dismiss();
    void postCapture(body).then(
      (response) => {
        if (abandoned.current || token !== active.current) return;
        applyCapture(response);
      },
      (error: unknown) => {
        if (abandoned.current || token !== active.current) return;
        setCaptureIsError(true);
        setCaptureMessage(error instanceof Error ? error.message : 'Could not read that.');
      },
    ).finally(() => {
      if (token === active.current) {
        sending.current = false;
        setWaiting(false);
      }
    });
  }

  function addText() {
    const note = text.trim();
    if (note === '') return;
    runCapture({ text: note, mode: 'workout' });
  }

  async function captureFrom(source: 'camera' | 'library') {
    if (sending.current || pickingRef.current) return;
    sending.current = true;
    setPhotoError(null);
    setCaptureMessage(null);
    let handedOff = false;
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setPhotoError('Camera access is off. Turn it on in Settings to take photos.');
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || result.assets.length === 0) return;
      const image = await prepareImage(result.assets[0]);
      handedOff = true;
      sending.current = false;
      runCapture({ image, mode: 'workout' });
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Could not use that photo.');
    } finally {
      if (!handedOff) sending.current = false;
    }
  }

  function selectMain(id: MuscleId) {
    const next = main === id ? null : id;
    setMain(next);
    if (next) setSecondary((currentMuscles) => currentMuscles.filter((item) => !conflicts(next, item)));
  }

  function toggleSecondary(id: MuscleId) {
    if (main && conflicts(main, id)) return;
    setSecondary((currentMuscles) => {
      if (currentMuscles.includes(id)) return currentMuscles.filter((item) => item !== id);
      const kept = currentMuscles.filter((item) => !conflicts(item, id));
      if (kept.length >= MAX_SECONDARY) return currentMuscles;
      return [...kept, id];
    });
  }

  async function create() {
    const trimmed = name.trim();
    if (pickingRef.current || sending.current || trimmed === '' || (kind !== 'cardio' && main === null)) return;
    pickingRef.current = true;
    setPicking(true);
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createExercise({ name: trimmed, kind, main_muscle: main, secondary_muscles: secondary });
      void queryClient.invalidateQueries({ queryKey: ['exercises'] });
      await commit(created);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'Could not save that exercise.');
    } finally {
      pickingRef.current = false;
      setPicking(false);
      setCreating(false);
    }
  }

  const busy = waiting || picking;
  const canCreate = name.trim() !== '' && (kind === 'cardio' || main !== null) && !busy;
  const secondaryFull = secondary.length >= MAX_SECONDARY;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          <Pressable accessibilityRole="button" onPress={close}>
            <ThemedText type="linkPrimary">Close</ThemedText>
          </Pressable>
          <ThemedText type="subtitle">{exerciseKey ? 'Change exercise' : 'Add exercise'}</ThemedText>

          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Search exercises"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="Search exercises"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
          />
          <EquipmentFilterBar value={equipment} onChange={setEquipment} />
          {searching && results.isError ? <ThemedText themeColor="danger">{results.error.message}</ThemedText> : null}
          {!searching && recents.isError ? <ThemedText themeColor="danger">{recents.error.message}</ThemedText> : null}
          {searching && results.isPending ? <ThemedText themeColor="textSecondary">Searching…</ThemedText> : null}
          {!searching && recents.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {(searching ? found : recent).map((exercise) => (
            <ExerciseOption key={exercise.id} exercise={exercise} disabled={busy} onPress={() => pick(exercise)} />
          ))}
          {searching && results.isSuccess && !results.isPlaceholderData && found.length === 0 ? (
            <ThemedText themeColor="textSecondary">
              {query.length >= MIN_QUERY_LENGTH ? `No exercises match “${query}” with that equipment.` : 'No exercises use that equipment.'}
            </ThemedText>
          ) : null}
          {!searching && recents.isSuccess && recent.length === 0 ? (
            <ThemedText themeColor="textSecondary">No recent exercises yet.</ThemedText>
          ) : null}

          {target === 'plan' ? null : (
            <>
              <ThemedText type="smallBold">Type what you did</ThemedText>
              <TextInput
                style={[styles.input, styles.note, { color: theme.text, backgroundColor: theme.backgroundElement }]}
                value={text}
                onChangeText={setText}
                placeholder="e.g. bench 3x8 at 155, then pull-ups"
                placeholderTextColor={theme.textSecondary}
                accessibilityLabel="What you did"
                multiline
              />
              <ThemedText type="small" themeColor="textSecondary">
                Tip: tap the mic on your keyboard to say it instead of typing.
              </ThemedText>
              <Button label="Add" disabled={text.trim() === '' || busy} onPress={addText} />

              <ThemedText type="smallBold">Photo of machine</ThemedText>
              <Button label="Take a photo" kind="secondary" disabled={busy} onPress={() => void captureFrom('camera')} />
              <Button label="Choose a photo" kind="secondary" disabled={busy} onPress={() => void captureFrom('library')} />
            </>
          )}

          {waiting ? (
            <>
              <ThemedText themeColor="textSecondary">Reading your workout… this can take up to half a minute.</ThemedText>
              <Button label="Cancel" kind="secondary" onPress={cancelCapture} />
            </>
          ) : null}
          {photoError ? <ThemedText themeColor="danger">{photoError}</ThemedText> : null}
          {captureMessage ? (
            <ThemedText themeColor={captureIsError ? 'danger' : 'textSecondary'}>
              {captureMessage}
            </ThemedText>
          ) : null}

          <ThemedView type="backgroundElement" style={styles.create}>
            <ThemedText type="smallBold">Create exercise</ThemedText>
            <TextInput
              style={[styles.input, { color: theme.text, backgroundColor: theme.background }]}
              value={name}
              onChangeText={setName}
              placeholder="Exercise name"
              placeholderTextColor={theme.textSecondary}
              accessibilityLabel="Exercise name"
              autoCapitalize="words"
              maxLength={200}
            />
            <View style={styles.chips}>
              {EXERCISE_KINDS.map((option) => (
                <Chip key={option} label={KIND_LABELS[option]} selected={kind === option} onPress={() => setKind(option)} />
              ))}
            </View>
            <ThemedText type="smallBold">Main muscle</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {kind === 'cardio' ? 'Optional for cardio.' : 'Required.'}
            </ThemedText>
            <MusclePicker selected={main ? [main] : []} onSelect={selectMain} />
            <ThemedText type="smallBold">Other muscles</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Up to 4.
            </ThemedText>
            <MusclePicker
              selected={secondary}
              onSelect={toggleSecondary}
              isDisabled={(id) => (main !== null && conflicts(main, id)) || (secondaryFull && !secondary.includes(id))}
            />
            {createError ? <ThemedText themeColor="danger">{createError}</ThemedText> : null}
            <Button label={creating ? 'Saving…' : 'Save exercise'} disabled={!canCreate} onPress={() => void create()} />
          </ThemedView>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  input: { padding: Spacing.three, borderRadius: Spacing.three, fontSize: 16 },
  note: { minHeight: 80, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  create: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
});
