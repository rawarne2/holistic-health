import { countMuscles, isActive, isPlanned, workoutDisplayName, type CountedSet, type SessionExercise, type WorkoutState } from '@hh/shared';
import { router, useIsFocused } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTrayBarBottom } from '@/components/tray-bar';
import { restClock, useNow, useRestSecondsLeft } from '@/components/workout/rest-timer';
import { Radius, Spacing } from '@/constants/theme';
import { useWorkout } from '@/ctx/workout';

/** The bar's height: one 20pt line of text plus its padding above and below, like the tray bar. */
export const WORKOUT_BAR_HEIGHT = 20 + 2 * Spacing.three;

const musclesOf = (exercise: SessionExercise) =>
  exercise.ref.type === 'library' ? exercise.ref.exercise : exercise.ref.pending;

/** The workout's name, else its two most-trained groups so far, else "Workout". */
export function workoutTitle(state: WorkoutState): string {
  const sets: CountedSet[] = state.exercises.flatMap((exercise) => {
    const { main_muscle, secondary_muscles } = musclesOf(exercise);
    return exercise.sets.map((set) => ({ is_warmup: set.is_warmup, main_muscle, secondary_muscles }));
  });
  return workoutDisplayName(state.name, countMuscles(sets));
}

export const setCount = (state: WorkoutState) => state.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);

/** "24 min", or "1 h 5 min". */
export function elapsedText(startedAt: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(startedAt).getTime()) / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Whether this tab shows the workout bar: a workout is ready or running and this tab is in front (not the workout screen). */
function useWorkoutBarShown(): boolean {
  const { workout } = useWorkout();
  const focused = useIsFocused();
  return focused && isActive(workout);
}

/** The room the workout bar takes above the tab bar, for content and the tray bar to clear; 0 when hidden. */
export function useWorkoutBarSpace(): number {
  return useWorkoutBarShown() ? WORKOUT_BAR_HEIGHT + Spacing.two : 0;
}

/** The ready or running workout, collapsed: its name, time so far, sets, and the rest countdown. Tap to open it. */
export function WorkoutBar() {
  const shown = useWorkoutBarShown();
  return shown ? <WorkoutBarBody /> : null;
}

function WorkoutBarBody() {
  const { workout } = useWorkout();
  const bottom = useTrayBarBottom();
  const now = useNow();
  const rest = useRestSecondsLeft(workout, now);
  const sets = setCount(workout);
  const planned = isPlanned(workout);
  const exercises = workout.exercises.length;
  const parts = planned
    ? [workoutTitle(workout), 'ready', `${exercises} exercise${exercises === 1 ? '' : 's'}`]
    : [workoutTitle(workout), elapsedText(workout.startedAt!, now), `${sets} set${sets === 1 ? '' : 's'}`];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open workout: ${parts.join(', ')}${rest !== null ? `, rest ${restClock(rest)}` : ''}`}
      onPress={() => router.push('/workout')}
      style={[styles.wrap, { bottom }]}>
      <ThemedView type="energy" style={styles.bar}>
        <ThemedText type="smallBold" themeColor="onEnergy" numberOfLines={1} style={styles.label}>
          {parts.join(' · ')}
        </ThemedText>
        <ThemedText type="smallBold" themeColor="onEnergy" style={styles.rest}>
          {rest !== null ? `Rest ${restClock(rest)}` : planned ? 'Start ›' : 'Open ›'}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: Spacing.four, right: Spacing.four },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.card,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  label: { flexShrink: 1 },
  rest: { fontVariant: ['tabular-nums'] },
});
