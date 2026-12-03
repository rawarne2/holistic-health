import { sumNutrients, trayItemFromLogged } from '@hh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useWorkoutBarSpace, WorkoutBar } from '@/components/workout/workout-bar';
import { WorkoutRow } from '@/components/workout/workout-row';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { newTrayKey, useTray } from '@/ctx/tray';
import { newWorkoutKey, useWorkout } from '@/ctx/workout';
import { useTheme } from '@/hooks/use-theme';
import { dayKey, dayRange } from '@/lib/day';
import { deleteMeal, mealsForDay, type Meal } from '@/lib/meals';
import { deleteWorkout, workoutsBetween, type LoggedWorkout } from '@/lib/workouts';

const UNDO_MS = 5000;

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// What a pending delete is removing. Both kinds share the one 5-second undo window.
type DeleteTarget = { kind: 'meal'; meal: Meal } | { kind: 'workout'; workout: LoggedWorkout };
const targetId = (target: DeleteTarget) => (target.kind === 'meal' ? target.meal.id : target.workout.id);

export default function TodayScreen() {
  const queryClient = useQueryClient();
  const { tray, dispatch } = useTray();
  const { workout, dispatch: workoutDispatch } = useWorkout();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const workoutBarSpace = useWorkoutBarSpace();
  const today = dayKey(new Date());
  const running = workout.mode === 'live' && workout.startedAt !== null;
  const meals = useQuery({ queryKey: ['meals', today], queryFn: () => mealsForDay(new Date()) });
  const workouts = useQuery({
    queryKey: ['workouts', 'day', today],
    queryFn: () => {
      const { start, end } = dayRange(new Date());
      return workoutsBetween(new Date(start), new Date(end));
    },
  });

  // A deleted entry disappears at once but is only removed for real after the undo window.
  const [pendingDelete, setPendingDelete] = useState<DeleteTarget | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function removeForReal(target: DeleteTarget) {
    try {
      if (target.kind === 'meal') await deleteMeal(target.meal.id);
      else await deleteWorkout(target.workout.id);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete that entry.');
    }
    setPendingDelete((current) => (current && targetId(current) === targetId(target) ? null : current));
    if (target.kind === 'meal') {
      await queryClient.invalidateQueries({ queryKey: ['meals'] });
      await queryClient.invalidateQueries({ queryKey: ['foods'] });
    } else {
      await queryClient.invalidateQueries({ queryKey: ['workouts'] });
    }
  }

  function startDelete(target: DeleteTarget) {
    setDeleteError(null);
    if (timer.current) clearTimeout(timer.current);
    if (pendingDelete) void removeForReal(pendingDelete); // only one undo at a time
    // Don't leave the tray editing a meal that is going away. Undo brings the meal back but leaves the tray
    // cleared; tap the meal again to edit it.
    if (target.kind === 'meal' && tray.editingMealId === target.meal.id) dispatch({ type: 'clear' });
    setPendingDelete(target);
    timer.current = setTimeout(() => void removeForReal(target), UNDO_MS);
  }

  function undoDelete() {
    if (timer.current) clearTimeout(timer.current);
    setPendingDelete(null);
  }

  function repeat(logged: LoggedWorkout) {
    if (running) return;
    workoutDispatch({
      type: 'startFrom',
      now: new Date().toISOString(),
      exercises: logged.exercises.map(({ exercise, sets }) => ({ exercise, lastTime: sets })),
      newKey: newWorkoutKey,
    });
    router.push('/workout');
  }

  function openForEdit(meal: Meal) {
    if (pendingDelete?.kind === 'meal' && pendingDelete.meal.id === meal.id) return; // already deleted, waiting out the undo
    if (tray.editingMealId === meal.id) {
      router.push('/tray'); // the tray already holds this meal
      return;
    }
    const start = () => {
      dispatch({
        type: 'edit',
        mealId: meal.id,
        eatenAt: meal.eaten_at,
        mealType: meal.meal_type,
        items: meal.meal_items.map((item) => trayItemFromLogged(item, newTrayKey())),
      });
      router.push('/tray');
    };
    if (tray.items.length === 0) return start();
    Alert.alert("Replace what's in your tray?", 'Its items will be removed from the tray.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Replace', style: 'destructive', onPress: start },
    ]);
  }

  const deletedId = pendingDelete ? targetId(pendingDelete) : null;
  const visibleMeals = (meals.data ?? []).filter((meal) => meal.id !== deletedId);
  const visibleWorkouts = (workouts.data ?? []).filter((logged) => logged.id !== deletedId);
  const totals = sumNutrients(visibleMeals.flatMap((meal) => meal.meal_items));

  // One timeline, earliest first, by when the meal was eaten or the workout started.
  type Entry = ({ kind: 'meal'; meal: Meal } | { kind: 'workout'; workout: LoggedWorkout }) & { at: number };
  const entries: Entry[] = [
    ...visibleMeals.map((meal): Entry => ({ kind: 'meal', meal, at: new Date(meal.eaten_at).getTime() })),
    ...visibleWorkouts.map((logged): Entry => ({ kind: 'workout', workout: logged, at: new Date(logged.started_at).getTime() })),
  ].sort((a, b) => a.at - b.at);

  const nothing = meals.isSuccess && workouts.isSuccess && entries.length === 0 && !running;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView
          // The tab bar sits on top of the home-indicator area, so clear both, and the workout bar when it shows.
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + BottomTabInset + workoutBarSpace + Spacing.four }]}>
          <View style={styles.header}>
            <ThemedText type="subtitle">Today</ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Profile"
              onPress={() => router.push('/profile')}>
              <ThemedView type="backgroundElement" style={styles.avatar}>
                <SymbolView
                  name={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }}
                  tintColor={theme.text}
                  size={24}
                />
              </ThemedView>
            </Pressable>
          </View>

          <ThemedView type="backgroundElement" style={styles.card}>
            <ThemedText type="title">{Math.round(totals.kcal)}</ThemedText>
            <ThemedText themeColor="textSecondary">calories eaten</ThemedText>
            <ThemedText>
              {Math.round(totals.protein_g)} g protein · {Math.round(totals.carbs_g)} g carbs · {Math.round(totals.fat_g)} g fat
            </ThemedText>
          </ThemedView>

          {pendingDelete ? (
            <ThemedView type="backgroundElement" style={styles.undo}>
              <ThemedText>Entry deleted.</ThemedText>
              <Pressable accessibilityRole="button" onPress={undoDelete}>
                <ThemedText type="linkPrimary">Undo</ThemedText>
              </Pressable>
            </ThemedView>
          ) : null}
          {deleteError ? <ThemedText style={styles.error}>{deleteError}</ThemedText> : null}
          {meals.isError ? <ThemedText style={styles.error}>{meals.error.message}</ThemedText> : null}
          {workouts.isError ? <ThemedText style={styles.error}>{workouts.error.message}</ThemedText> : null}

          {running ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Workout in progress"
              accessibilityHint="Opens the workout you are logging"
              onPress={() => router.push('/workout')}>
              <ThemedView type="backgroundElement" style={styles.inProgress}>
                <ThemedText type="smallBold">Workout in progress</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Tap to keep logging.
                </ThemedText>
              </ThemedView>
            </Pressable>
          ) : null}

          {meals.isPending || workouts.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {nothing ? (
            <View style={styles.empty}>
              <ThemedText themeColor="textSecondary">Nothing logged yet.</ThemedText>
              <Button label="Log food" onPress={() => router.navigate('/food')} />
            </View>
          ) : null}

          {entries.map((entry) =>
            entry.kind === 'workout' ? (
              <WorkoutRow
                key={`w-${entry.workout.id}`}
                workout={entry.workout}
                onPress={() => router.push({ pathname: '/workout-edit', params: { id: entry.workout.id } })}
                onSameAsLastTime={() => repeat(entry.workout)}
                sameDisabled={running}
                onDelete={() => startDelete({ kind: 'workout', workout: entry.workout })}
              />
            ) : (
              <ThemedView key={`m-${entry.meal.id}`} type="backgroundElement" style={styles.mealCard}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${entry.meal.meal_type}, ${timeOf(entry.meal.eaten_at)}`}
                  onPress={() => openForEdit(entry.meal)}
                  style={styles.mealBody}>
                  <View style={styles.mealHeader}>
                    <ThemedText type="smallBold">
                      {capitalize(entry.meal.meal_type)} · {timeOf(entry.meal.eaten_at)}
                    </ThemedText>
                  </View>
                  {entry.meal.meal_items.map((item) => (
                    <View key={item.id} style={styles.item}>
                      <View style={styles.itemText}>
                        <ThemedText>{item.name}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {[item.detail, item.portion_label].filter(Boolean).join(' · ')}
                          {item.numbers_from === 'estimate' ? ' · estimated' : ''}
                        </ThemedText>
                      </View>
                      <ThemedText type="smallBold">{Math.round(item.kcal)} kcal</ThemedText>
                    </View>
                  ))}
                </Pressable>
                {/* A sibling of the tappable body, so tapping Delete never opens the editor. */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${entry.meal.meal_type}`}
                  hitSlop={Spacing.two}
                  onPress={() => startDelete({ kind: 'meal', meal: entry.meal })}
                  style={styles.deleteLink}>
                  <ThemedText type="linkPrimary">Delete</ThemedText>
                </Pressable>
              </ThemedView>
            ),
          )}
        </ScrollView>
      </SafeAreaView>
      <WorkoutBar />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  content: { padding: Spacing.four, gap: Spacing.three },
  mealCard: { borderRadius: Spacing.three },
  mealBody: { padding: Spacing.three, gap: Spacing.two },
  deleteLink: { position: 'absolute', top: Spacing.three, right: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  inProgress: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
  undo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  empty: { gap: Spacing.three },
  mealHeader: { paddingRight: Spacing.six, minHeight: Spacing.four },
  item: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three },
  itemText: { flex: 1 },
  error: { color: '#D92D20' },
});
