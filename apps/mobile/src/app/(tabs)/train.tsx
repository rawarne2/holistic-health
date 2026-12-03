import { countMuscles, weekStart } from '@hh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MuscleSummary } from '@/components/workout/muscle-summary';
import { useNow } from '@/components/workout/rest-timer';
import { elapsedText, useWorkoutBarSpace, WorkoutBar } from '@/components/workout/workout-bar';
import { WorkoutRow } from '@/components/workout/workout-row';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { newWorkoutKey, useWorkout } from '@/ctx/workout';
import { dayKey } from '@/lib/day';
import { muscleSets, recentWorkouts, type LoggedWorkout } from '@/lib/workouts';

export default function TrainScreen() {
  const queryClient = useQueryClient();
  const { workout, dispatch } = useWorkout();
  const insets = useSafeAreaInsets();
  const workoutBarSpace = useWorkoutBarSpace();
  const running = workout.mode === 'live' && workout.startedAt !== null;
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

  // The first focus is the mount, which already fetches. Later visits pick up a workout just saved.
  const skipRefresh = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (skipRefresh.current) {
        skipRefresh.current = false;
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ['workouts'] });
    }, [queryClient]),
  );

  function repeat(logged: LoggedWorkout) {
    if (running) return;
    dispatch({
      type: 'startFrom',
      now: new Date().toISOString(),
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
          <ThemedText type="subtitle">Train</ThemedText>
          {running && workout.startedAt ? (
            <ResumeButton startedAt={workout.startedAt} />
          ) : (
            <Button
              label="Start workout"
              onPress={() => {
                dispatch({ type: 'start', now: new Date().toISOString() });
                router.push('/workout');
              }}
            />
          )}

          <ThemedText type="smallBold">This week</ThemedText>
          {muscles.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {muscles.isError ? <ThemedText style={styles.error}>{muscles.error.message}</ThemedText> : null}
          {muscles.isSuccess ? (
            muscles.data.length === 0 ? (
              <ThemedText themeColor="textSecondary">No muscle groups worked this week.</ThemedText>
            ) : (
              <MuscleSummary counts={countMuscles(muscles.data)} />
            )
          ) : null}

          <ThemedText type="smallBold">Recent workouts</ThemedText>
          {recent.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {recent.isError ? <ThemedText style={styles.error}>{recent.error.message}</ThemedText> : null}
          {recent.isSuccess && recent.data.length === 0 ? <ThemedText themeColor="textSecondary">No workouts yet.</ThemedText> : null}
          {recent.data?.map((logged) => (
            <WorkoutRow
              key={logged.id}
              workout={logged}
              onPress={() => router.push({ pathname: '/workout-edit', params: { id: logged.id } })}
              onSameAsLastTime={() => repeat(logged)}
              sameDisabled={running}
            />
          ))}

          <Button label="Log a past workout" kind="secondary" onPress={() => router.push('/workout-edit')} />
        </ScrollView>
      </SafeAreaView>
      <WorkoutBar />
    </ThemedView>
  );
}

function ResumeButton({ startedAt }: { startedAt: string }) {
  const now = useNow();
  return <Button label={`Resume · ${elapsedText(startedAt, now)}`} onPress={() => router.push('/workout')} />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  error: { color: '#D92D20' },
});
