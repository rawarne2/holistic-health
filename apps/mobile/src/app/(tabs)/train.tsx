import { countMuscles, currentRacePlan, isActive, isPlanned, isRunning, racePlanOn, timeToGo, weeklyPlanBack, weekStart } from '@hh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { IconButton } from '@/components/icon-button';
import { RunList } from '@/components/run/run-list';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TextLink } from '@/components/workout/exercise-choices';
import { MuscleSummary } from '@/components/workout/muscle-summary';
import { useNow } from '@/components/workout/rest-timer';
import { elapsedText, useWorkoutBarSpace, WorkoutBar } from '@/components/workout/workout-bar';
import { WorkoutRow } from '@/components/workout/workout-row';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { newWorkoutKey, useWorkout } from '@/ctx/workout';
import { dayFromKey, dayKey, dayName } from '@/lib/day';
import { planQuery } from '@/lib/plan';
import { todayText } from '@/lib/plan-form';
import { recentRunsQuery, RUNS_KEY } from '@/lib/runs';
import { muscleSets, recentWorkouts, type LoggedWorkout } from '@/lib/workouts';

/** Runs listed here, and a few more read: those say whether there are others, and what else was run on the same day. */
const RUNS_SHOWN = 3;
const RUNS_READ = 8;

export default function TrainScreen() {
  const queryClient = useQueryClient();
  const { workout, dispatch } = useWorkout();
  const insets = useSafeAreaInsets();
  const workoutBarSpace = useWorkoutBarSpace();
  // One workout, ready or running, exists at a time.
  const active = isActive(workout);
  const weekKey = dayKey(weekStart(new Date()));

  const muscles = useQuery({
    queryKey: ['workouts', 'muscles', weekKey],
    queryFn: () => {
      const now = new Date();
      return muscleSets(weekStart(now), now);
    },
  });
  const recent = useQuery({
    queryKey: ['workouts', 'recent'],
    queryFn: () => recentWorkouts(10),
  });
  const runs = useQuery(recentRunsQuery(RUNS_READ));

  // The first focus is the mount, which already fetches. Later visits pick up a workout just saved.
  const skipRefresh = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (skipRefresh.current) {
        skipRefresh.current = false;
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ['workouts'] });
      void queryClient.invalidateQueries({ queryKey: RUNS_KEY });
    }, [queryClient]),
  );

  function repeat(logged: LoggedWorkout) {
    if (active) return;
    dispatch({
      type: 'planFrom',
      exercises: logged.exercises.map(({ exercise, sets }) => ({ exercise, lastTime: sets })),
      newKey: newWorkoutKey,
    });
    router.push('/workout');
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + BottomTabInset + workoutBarSpace + Spacing.four }]}>
          <View style={styles.titleRow}>
            <ThemedText type="subtitle">Train</ThemedText>
            <IconButton
              icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }}
              label="History"
              color="accent"
              onPress={() => router.push('/history')}
            />
          </View>
          {isPlanned(workout) ? (
            <Button label="Open workout" icon="play.fill" kind="energy" onPress={() => router.push('/workout')} />
          ) : isRunning(workout) && workout.startedAt ? (
            <ResumeButton startedAt={workout.startedAt} />
          ) : (
            <Button
              label="Start workout"
              icon="play.fill"
              kind="energy"
              onPress={() => {
                dispatch({ type: 'plan' });
                router.push('/workout');
              }}
            />
          )}
          <PlanCardsOnTrain />

          <ThemedText type="heading" style={styles.section}>
            This week
          </ThemedText>
          {muscles.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {muscles.isError ? <ThemedText themeColor="danger">{muscles.error.message}</ThemedText> : null}
          {muscles.isSuccess ? (
            muscles.data.length === 0 ? (
              <ThemedText themeColor="textSecondary">No sets logged this week yet.</ThemedText>
            ) : (
              <MuscleSummary counts={countMuscles(muscles.data)} />
            )
          ) : null}

          <View style={[styles.titleRow, styles.section]}>
            <ThemedText type="heading">Runs</ThemedText>
            {runs.data && runs.data.length > RUNS_SHOWN ? <TextLink label="All runs" onPress={() => router.navigate('/runs')} /> : null}
          </View>
          {runs.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {runs.isError ? <ThemedText themeColor="danger">{runs.error.message}</ThemedText> : null}
          {runs.data?.length === 0 ? <ThemedText themeColor="textSecondary">No runs yet.</ThemedText> : null}
          {runs.data ? <RunList runs={runs.data} shown={RUNS_SHOWN} /> : null}
          <Button label="Log a run" icon="figure.run" kind="secondary" onPress={() => router.navigate('/run-edit')} />

          <ThemedText type="heading" style={styles.section}>
            Recent workouts
          </ThemedText>
          {recent.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {recent.isError ? <ThemedText themeColor="danger">{recent.error.message}</ThemedText> : null}
          {recent.isSuccess && recent.data.length === 0 ? <ThemedText themeColor="textSecondary">No workouts yet.</ThemedText> : null}
          {recent.data?.map((logged) => (
            <WorkoutRow
              key={logged.id}
              workout={logged}
              onPress={() => router.push({ pathname: '/workout-edit', params: { id: logged.id } })}
              onSameAsLastTime={() => repeat(logged)}
              sameDisabled={active}
            />
          ))}

          <Button label="Log a past workout" icon="clock.arrow.circlepath" kind="secondary" onPress={() => router.push('/workout-edit')} />
        </ScrollView>
      </SafeAreaView>
      <WorkoutBar />
    </ThemedView>
  );
}

/** Opens the weekly plan and the race plan. The one in use says what it has for today; a waiting one says when it is on. */
function PlanCardsOnTrain() {
  const plan = useQuery(planQuery);
  const today = dayKey(new Date());
  const race = plan.data ? currentRacePlan(plan.data, today) : null;
  const running = plan.data ? racePlanOn(plan.data, today) : null;
  const weekly = running
    ? `Back on ${dayName(dayFromKey(weeklyPlanBack(running)))}`
    : plan.data
      ? todayText(plan.data, today)
      : plan.isError
        ? plan.error.message
        : 'Loading…';
  const last = race && (race.race_date ?? race.ends_on);
  const dated = race && last ? `${race.name} · ${timeToGo(today, last)}` : 'Follow a plan with its own dates, up to a race';
  const waiting = race && !running ? `Starts ${dayName(dayFromKey(race.starts_on))}` : null;
  return (
    <>
      {plan.data ? (
        <PlanCard
          title="Race plan"
          lines={[dated, running ? todayText(plan.data, today) : waiting].filter((line) => line !== null)}
          onPress={() => router.navigate(race ? '/race-plan' : '/race-plan-new')}
        />
      ) : null}
      <PlanCard title="Weekly plan" lines={[weekly]} isError={!plan.data && plan.isError} onPress={() => router.navigate('/weekly-plan')} />
    </>
  );
}

function PlanCard({ title, lines, isError = false, onPress }: { title: string; lines: string[]; isError?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, ...lines].join(', ')}
      accessibilityHint={`Opens your ${title.toLowerCase()}`}
      // Its screen opens with navigate, not push: a quick double tap would open it twice.
      onPress={onPress}
      style={({ pressed }) => (pressed ? styles.pressed : null)}>
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="heading">{title}</ThemedText>
        {lines.map((line) => (
          <ThemedText key={line} type="small" themeColor={isError ? 'danger' : 'textSecondary'}>
            {line}
          </ThemedText>
        ))}
      </ThemedView>
    </Pressable>
  );
}

function ResumeButton({ startedAt }: { startedAt: string }) {
  const now = useNow();
  return <Button label={`Resume workout · ${elapsedText(startedAt, now)}`} icon="play.fill" kind="energy" onPress={() => router.push('/workout')} />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  // A little more room above each section than between the items in it.
  section: { marginTop: Spacing.two },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.one },
  pressed: { opacity: 0.7 },
});
