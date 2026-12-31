import {
  currentWeek,
  PLAN_LIMITS,
  racePlanOn,
  versionsAfterSave,
  weekWithDay,
  type PlanSession,
  type RacePlan,
  type SessionKind,
  type TrainingPlan,
} from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { KIND_LABELS, SessionEditor } from '@/components/plan/session-editor';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { newWorkoutKey } from '@/ctx/workout';
import { dayFromKey, dayKey, dayName } from '@/lib/day';
import { planQuery, savePlan } from '@/lib/plan';
import {
  addExercise,
  formFromSessions,
  newSession,
  readPlanDay,
  WEEKDAY_NAMES,
  weekdayFromParam,
  type PlanDayForm,
  type SessionForm,
} from '@/lib/plan-form';
import { registerPlanPicker } from '@/lib/plan-picker';
import { saveRacePlanDay } from '@/lib/race-plan';
import { unitsQuery, type Units } from '@/lib/targets';

/** What the editor works on: how the day is called, what is on it, and how it is saved. */
type Source = {
  title: string;
  sessions: PlanSession[];
  /** A day of a dated plan, whose sessions hold more. */
  dated: boolean;
  save: (sessions: PlanSession[]) => Promise<void>;
  /** The plan with the day saved, to show at once. */
  apply: (plan: TrainingPlan, sessions: PlanSession[]) => TrainingPlan;
};

/** One weekday of the repeating week. Saved from the day it is then, which may be after midnight. */
function weekdaySource(plan: TrainingPlan, weekday: number): Source {
  const version = (sessions: PlanSession[]) => ({ effective_from: dayKey(new Date()), days: weekWithDay(plan, weekday, sessions) });
  return {
    title: WEEKDAY_NAMES[weekday - 1],
    sessions: currentWeek(plan)[weekday - 1],
    dated: false,
    save: (sessions) => savePlan(version(sessions)),
    apply: (current, sessions) => ({ ...current, versions: versionsAfterSave(current.versions, version(sessions)) }),
  };
}

/** One date of a dated plan. */
function dateSource(race: RacePlan, date: string): Source {
  return {
    title: dayName(dayFromKey(date)),
    sessions: race.days[date] ?? [],
    dated: true,
    save: async (sessions) => {
      // Midnight may have passed since it opened, and the database allows a day of slack for time zones.
      if (date < dayKey(new Date())) throw new Error('This day is over, so it stays as it was planned.');
      await saveRacePlanDay(race.id, date, sessions);
    },
    apply: (current, sessions) => ({
      ...current,
      races: current.races?.map((one) => (one.id === race.id ? { ...one, days: { ...one.days, [date]: sessions } } : one)),
    }),
  };
}

/** Edits one weekday of the repeating week, or with `date` that day of the dated plan. */
export default function PlanDayScreen() {
  const params = useLocalSearchParams<{ weekday?: string; date?: string }>();
  // Read once, so a screen open past midnight stays on its day.
  const [weekday] = useState(() => weekdayFromParam(params.weekday, dayKey(new Date())));
  const plan = useQuery(planQuery);
  const units = useQuery(unitsQuery);
  const error = plan.error ?? units.error;
  const { date } = params;
  const race = plan.data && date ? racePlanOn(plan.data, date) : null;
  const dated = race && date && date >= dayKey(new Date()) ? dateSource(race, date) : null;
  // Kept once there is one: a form being filled in stays, also when midnight passes or the plan ends behind it.
  const [opened, setOpened] = useState<Source | null>(null);
  if (dated && !opened) setOpened(dated);
  const source = !plan.data ? null : date ? opened : weekdaySource(plan.data, weekday);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        {/* Data first: once loaded, a refresh that fails must not replace a form being filled in. */}
        {source && units.data ? (
          <DayEditor source={source} units={units.data} />
        ) : (
          <>
            <Header onClose={() => router.back()} />
            <View style={styles.content}>
              {date ? null : <ThemedText type="subtitle">{WEEKDAY_NAMES[weekday - 1]}</ThemedText>}
              {plan.data && date && !source ? (
                <ThemedText>This day can&apos;t be changed: it is past, or no dated plan has it.</ThemedText>
              ) : error ? (
                <>
                  <ThemedText themeColor="danger">{error.message}</ThemedText>
                  <Button
                    label="Try again"
                    kind="secondary"
                    onPress={() => {
                      if (plan.isError) void plan.refetch();
                      if (units.isError) void units.refetch();
                    }}
                  />
                </>
              ) : (
                <ThemedText>Loading…</ThemedText>
              )}
            </View>
          </>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function Header({ onClose, disabled = false }: { onClose: () => void; disabled?: boolean }) {
  return (
    <View style={styles.header}>
      <Pressable accessibilityRole="button" disabled={disabled} onPress={onClose} style={disabled ? styles.disabled : null}>
        <ThemedText type="linkPrimary">Close</ThemedText>
      </Pressable>
    </View>
  );
}

const FIRST_KINDS: SessionKind[] = ['workout', 'run', 'activity', 'rest'];
/** Rest stands alone in its day. */
const SECOND_KINDS: SessionKind[] = ['workout', 'run', 'activity'];

type EditorProps = {
  /** The day as it is now. It fills in the form once, when the form opens; a later refresh leaves the form alone. */
  source: Source;
  units: Units;
};

function DayEditor({ source, units }: EditorProps) {
  const queryClient = useQueryClient();
  const [opened] = useState<PlanDayForm>(() => formFromSessions(source.sessions, source.dated));
  const [form, setForm] = useState(opened);
  const changed = JSON.stringify(form) !== JSON.stringify(opened);
  /** The kinds for a second session are showing. */
  const [addingSecond, setAddingSecond] = useState(false);
  // What is wrong shows only after a tap on Save: a new activity has no name yet, and that is no mistake.
  const [triedToSave, setTriedToSave] = useState(false);
  const read = readPlanDay(form);

  // Set synchronously on tap, so a quick double tap saves once.
  const saving = useRef(false);
  const save = useMutation({
    mutationFn: (sessions: PlanSession[]) => source.save(sessions),
    onSuccess: (_, sessions) => {
      // In the cache at once, so the week and today's cards never show the old plan, then refreshed.
      queryClient.setQueryData<TrainingPlan>(
        planQuery.queryKey,
        (current) => current && source.apply(current, sessions),
      );
      void queryClient.invalidateQueries({ queryKey: planQuery.queryKey });
    },
    onError: () => {
      saving.current = false;
    },
  });
  // From the tap until the save fails, nothing changes and the screen stays, so what is on screen is what is saved.
  const locked = save.isPending || save.isSuccess;

  function change(update: (current: PlanDayForm) => PlanDayForm) {
    if (!saving.current) setForm(update);
  }

  const changeSession = (key: string, update: (session: SessionForm) => SessionForm) =>
    change((current) => current.map((session) => (session.key === key ? update(session) : session)));

  function add(kind: SessionKind) {
    const session = newSession(kind, newWorkoutKey(), units, source.dated);
    // Checked again on the form as it is then: a quick double tap must not go past two, or put anything beside rest.
    change((current) => {
      const fits = kind === 'rest' ? current.length === 0 : current.length < PLAN_LIMITS.sessionsPerDay;
      return fits && !current.some((s) => s.kind === 'rest') ? [...current, session] : current;
    });
    setAddingSecond(false);
  }

  function remove(key: string) {
    change((current) => current.filter((session) => session.key !== key));
    setAddingSecond(false);
  }

  useEffect(() => () => registerPlanPicker(null), []);
  function pickExercise(key: string) {
    if (saving.current) return;
    registerPlanPicker((exercise) => changeSession(key, (session) => addExercise(session, exercise)));
    router.push({ pathname: '/add-exercise', params: { target: 'plan' } });
  }

  function saveNow() {
    if (saving.current) return;
    setTriedToSave(true);
    if ('problem' in read) return;
    saving.current = true;
    save.mutate(read.sessions, { onSuccess: () => router.back() });
  }

  const close = useCallback(() => {
    if (saving.current) return;
    if (!changed) return router.back();
    Alert.alert('Discard your changes?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
  }, [changed]);

  // Android's back button asks too. Only while this screen is in front, not under the exercise picker.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        close();
        return true;
      });
      return () => subscription.remove();
    }, [close]),
  );

  const canAddSecond = form.length > 0 && form.length < PLAN_LIMITS.sessionsPerDay && form[0].kind !== 'rest';
  const kindButtons = (kinds: SessionKind[]) =>
    kinds.map((kind) => (
      <Button key={kind} label={KIND_LABELS[kind]} kind="secondary" disabled={locked} onPress={() => add(kind)} />
    ));

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !changed && !locked }} />
      <Header onClose={close} disabled={locked} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        // The number pads have no Done key, so a drag closes them.
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets>
        <ThemedText type="subtitle">{source.title}</ThemedText>
        {form.length > 0 ? (
          <View pointerEvents={locked ? 'none' : 'auto'} style={[styles.sessions, locked ? styles.disabled : null]}>
            {form.map((session) => (
              <SessionEditor
                key={session.key}
                session={session}
                onChange={(update) => changeSession(session.key, update)}
                onRemove={() => remove(session.key)}
                onAddExercise={() => pickExercise(session.key)}
              />
            ))}
          </View>
        ) : null}
        {form.length === 0 ? <View style={styles.kinds}>{kindButtons(FIRST_KINDS)}</View> : null}
        {canAddSecond ? (
          addingSecond ? (
            <View style={styles.kinds}>
              <ThemedText type="smallBold">Add a second session</ThemedText>
              {kindButtons(SECOND_KINDS)}
            </View>
          ) : (
            <Button
              label="Add a second session"
              icon="plus"
              kind="secondary"
              disabled={locked}
              onPress={() => setAddingSecond(true)}
            />
          )
        ) : null}

        {triedToSave && 'problem' in read ? <ThemedText>{read.problem}</ThemedText> : null}
        {save.isError ? <ThemedText themeColor="danger">{save.error.message}</ThemedText> : null}
        <Button label={locked ? 'Saving…' : 'Save'} disabled={locked} onPress={saveNow} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', paddingHorizontal: Spacing.four, paddingTop: Spacing.three },
  content: { padding: Spacing.four, gap: Spacing.four },
  sessions: { gap: Spacing.four },
  kinds: { gap: Spacing.two },
  disabled: { opacity: 0.5 },
});
