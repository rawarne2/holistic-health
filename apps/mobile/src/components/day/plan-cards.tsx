import {
  isActive,
  moveDays,
  openSessions,
  sessionsForDay,
  sessionSummary,
  type DaySession,
  type LoggedForPlan,
  type LoggedSet,
  type PlanChange,
  type TrainingPlan,
} from '@hh/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Chip } from '@/components/chip';
import { PlannedExercises } from '@/components/day/planned-exercises';
import { SessionNotes } from '@/components/day/session-notes';
import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TextLink } from '@/components/workout/exercise-choices';
import { Radius, Spacing } from '@/constants/theme';
import { newWorkoutKey, useWorkout } from '@/ctx/workout';
import { dayFromKey, dayName } from '@/lib/day';
import { planQuery, removePlanChange, savePlanChange } from '@/lib/plan';
import { awayFrom, findChange, sessionDetail, undoChange, withChange, type ChangeId } from '@/lib/plan-logic';
import { lastSets } from '@/lib/workouts';

const nameOf = (day: string) => dayName(dayFromKey(day));
/** Unique within a day: a moved session keeps the date it was planned for. */
const idOf = ({ plannedFor, session }: DaySession) => `${plannedFor} ${session.key}`;

type Props = {
  /** The day shown, "YYYY-MM-DD". Give the component this as its `key` too: what it remembers belongs to one day. */
  day: string;
  plan: TrainingPlan;
  /** The day's workouts and runs: `loggedOnDay`. */
  logged: LoggedForPlan[];
  /** `day` is today: cards with Start, move and skip. Otherwise one quiet line for each session not logged. */
  today: boolean;
};

/** The sessions the weekly plan has for a day that nothing logged has closed yet. */
export function PlanCards({ day, plan, logged, today }: Props) {
  const open = openSessions(sessionsForDay(plan, day).sessions, logged);
  if (today) return <TodayCards day={day} plan={plan} open={open} />;
  return open.map((planned) => (
    <ThemedText key={idOf(planned)} type="small" themeColor="textSecondary">
      Planned: {sessionSummary(planned.session)}
    </ThemedText>
  ));
}

function TodayCards({ day, plan, open }: { day: string; plan: TrainingPlan; open: DaySession[] }) {
  const start = useStart();
  const { change, error } = useChangePlan();
  // Sessions moved here from another day, then moved on or skipped: their quiet line needs remembering.
  const [leftHere, setLeftHere] = useState<DaySession[]>([]);

  function changeSession(planned: DaySession, movedTo: string | null) {
    if (planned.plannedFor !== day) {
      setLeftHere((current) => [...current.filter((left) => idOf(left) !== idOf(planned)), planned]);
    }
    const id = { date: planned.plannedFor, session_key: planned.session.key };
    change.mutate({ id, change: { ...id, moved_to: movedTo } });
  }

  return (
    <>
      {open.map((planned) => (
        <SessionCard
          key={idOf(planned)}
          planned={planned}
          day={day}
          starting={start.starting}
          onStart={() => void start.start(planned)}
          onChange={(movedTo) => changeSession(planned, movedTo)}
        />
      ))}
      {awayFrom(plan, day, leftHere).map((away) => {
        const text = `${away.session.name} ${away.movedTo ? `moved to ${nameOf(away.movedTo)}` : 'skipped'}`;
        return (
          <View key={idOf(away)} style={styles.away}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.grow}>
              {text}
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Undo, ${text}`}
              hitSlop={Spacing.two}
              onPress={() =>
                change.mutate({
                  id: { date: away.plannedFor, session_key: away.session.key },
                  change: undoChange(away, day),
                })
              }>
              <ThemedText type="linkPrimary">Undo</ThemedText>
            </Pressable>
          </View>
        );
      })}
      {error ? <ThemedText themeColor="danger">{error}</ThemedText> : null}
    </>
  );
}

type CardProps = {
  planned: DaySession;
  day: string;
  /** A workout is being set up: Start waits. */
  starting: boolean;
  onStart: () => void;
  /** Move to another day, or skip (null). */
  onChange: (movedTo: string | null) => void;
};

function SessionCard({ planned, day, starting, onStart, onChange }: CardProps) {
  const [moving, setMoving] = useState(false);
  const { session, plannedFor } = planned;
  const rest = session.kind === 'rest';
  const name = rest ? sessionSummary(session) : session.name;
  const detail = sessionDetail(session);
  const days = moveDays(plannedFor, day);

  function openMenu() {
    Alert.alert(name, undefined, [
      ...(days.length > 0 ? [{ text: 'Move to another day', onPress: () => setMoving(true) }] : []),
      { text: 'Skip', onPress: () => onChange(null) },
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={rest ? null : styles.besideMenu}>
        <ThemedText type="heading">{name}</ThemedText>
        {detail ? (
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        ) : null}
        {plannedFor !== day ? (
          <ThemedText type="small" themeColor="textSecondary">
            Moved from {nameOf(plannedFor)}
          </ThemedText>
        ) : null}
      </View>
      {session.extras ? <SessionNotes extras={session.extras} /> : null}
      {session.kind === 'workout' && session.exercises.length > 0 ? <PlannedExercises exercises={session.exercises} /> : null}
      {moving ? (
        <View style={styles.move}>
          <ThemedText type="small" themeColor="textSecondary">
            Move to
          </ThemedText>
          <View style={styles.days}>
            {days.map((to) => (
              <Chip key={to} label={nameOf(to)} selected={false} onPress={() => onChange(to)} />
            ))}
          </View>
          <TextLink label="Cancel" onPress={() => setMoving(false)} />
        </View>
      ) : session.kind === 'workout' ? (
        <Button
          label="Start"
          accessibilityLabel={`Start ${name}`}
          icon="play.fill"
          kind="energy"
          disabled={starting}
          onPress={onStart}
        />
      ) : session.kind === 'run' ? (
        <Button
          label="Log run"
          accessibilityLabel={`Log ${name}`}
          kind="secondary"
          onPress={() => router.navigate({ pathname: '/run-edit', params: { date: day, plannedKey: session.key } })}
        />
      ) : null}
      {rest ? null : (
        <View style={styles.more}>
          <IconButton
            icon={{ ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' }}
            label={`More for ${name}`}
            onPress={openMenu}
          />
        </View>
      )}
    </ThemedView>
  );
}

/** Sets up a planned workout, ready to start, and opens it. */
function useStart() {
  const { workout, dispatch } = useWorkout();
  const navigation = useNavigation();
  const active = isActive(workout);
  // False once a workout is running or ready, or the cards are gone (another day): a start still loading is dropped.
  const canStart = useRef(false);
  useEffect(() => {
    canStart.current = !active;
    return () => {
      canStart.current = false;
    };
  }, [active]);

  // Set synchronously on tap, so a quick double tap starts once.
  const startingRef = useRef(false);
  const [starting, setStarting] = useState(false);

  async function start({ session }: DaySession) {
    if (startingRef.current || !canStart.current) return;
    startingRef.current = true;
    setStarting(true);
    let last = new Map<string, LoggedSet[]>();
    try {
      last = await lastSets(session.exercises.map(({ exercise }) => exercise.id));
    } catch {
      // Last time is only a prefill: start without it rather than not at all.
    }
    startingRef.current = false;
    setStarting(false);
    // Not over another screen opened meanwhile, nor from another tab.
    if (!canStart.current || !navigation.isFocused()) return;
    canStart.current = false;
    dispatch({
      type: 'planFrom',
      name: session.name,
      exercises: session.exercises.map(({ exercise, ...plan }) => ({ exercise, lastTime: last.get(exercise.id) ?? [], plan })),
      newKey: newWorkoutKey,
    });
    router.push('/workout');
  }

  return { start, starting };
}

const CHANGE_KEY = ['plan-change'];

/**
 * While changes are being saved: what the server is known to have for each session they touch (null is no change).
 * Outside the component, so it outlives the cards like the saves do.
 */
const onServer = new Map<string, PlanChange | null>();
const serverKey = (id: ChangeId) => `${id.date} ${id.session_key}`;

/** Saves a move, a skip or an undo. Shown at once, and put back to what the server has if saving fails. */
function useChangePlan() {
  const queryClient = useQueryClient();
  // Kept apart from the mutation, which only knows its latest call: an earlier one can fail after an Undo was tapped.
  const [error, setError] = useState<string | null>(null);
  const { queryKey } = planQuery;
  const change = useMutation({
    mutationKey: CHANGE_KEY,
    // One at a time, so a quick Undo reaches the server after the change it undoes.
    scope: { id: 'plan-change' },
    // A null change removes the one saved.
    mutationFn: ({ id, change }: { id: ChangeId; change: PlanChange | null }) =>
      change ? savePlanChange(change) : removePlanChange(id.date, id.session_key),
    onMutate: async ({ id, change }) => {
      setError(null);
      await queryClient.cancelQueries({ queryKey });
      const plan = queryClient.getQueryData<TrainingPlan>(queryKey);
      if (!plan) return;
      // With no save of this session under way, the plan shown is what the server has.
      if (!onServer.has(serverKey(id))) onServer.set(serverKey(id), findChange(plan, id));
      queryClient.setQueryData(queryKey, withChange(plan, id, change));
    },
    onSuccess: (_, { id, change }) => {
      onServer.set(serverKey(id), change);
    },
    onError: (failure, { id }) => {
      setError(failure.message);
      const saved = onServer.get(serverKey(id)) ?? null;
      queryClient.setQueryData<TrainingPlan>(queryKey, (plan) => plan && withChange(plan, id, saved));
    },
    onSettled: () => {
      // Only after the last one: a refresh in between would briefly show the plan without a change still waiting.
      if (queryClient.isMutating({ mutationKey: CHANGE_KEY }) > 1) return;
      onServer.clear();
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  return { change, error };
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  besideMenu: { paddingRight: Spacing.five },
  more: { position: 'absolute', top: Spacing.two, right: Spacing.two },
  move: { gap: Spacing.two, alignItems: 'flex-start' },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  away: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three },
  grow: { flex: 1 },
});
