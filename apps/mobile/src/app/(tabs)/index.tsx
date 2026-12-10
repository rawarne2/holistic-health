import { isActive, isPlanned, sumNutrients, trayItemFromLogged } from '@hh/shared';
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
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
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
  const active = isActive(workout);
  const planned = isPlanned(workout);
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
    if (active) return;
    workoutDispatch({
      type: 'planFrom',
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

  const nothing = meals.isSuccess && workouts.isSuccess && entries.length === 0 && !active;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView
          // The tab bar sits on top of the home-indicator area, so clear both, and the workout bar when it shows.
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + BottomTabInset + workoutBarSpace + Spacing.four }]}>
          <View style={styles.header}>
            <View>
              <ThemedText type="small" themeColor="textSecondary">
                {new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
              </ThemedText>
              <ThemedText type="subtitle">Today</ThemedText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Profile"
              onPress={() => router.push('/profile')}>
              <ThemedView type="backgroundElement" style={styles.avatar}>
                <SymbolView
                  name={{ ios: 'person.fill', android: 'account_circle', web: 'account_circle' }}
                  tintColor={theme.accent}
                  size={20}
                />
              </ThemedView>
            </Pressable>
          </View>

          <ThemedView
            type="backgroundElement"
            style={styles.card}
            accessible
            accessibilityLabel={`${Math.round(totals.kcal)} calories eaten: ${Math.round(totals.protein_g)} grams protein, ${Math.round(totals.carbs_g)} grams carbs, ${Math.round(totals.fat_g)} grams fat`}>
            <View style={styles.kcalLine}>
              <ThemedText type="title">{Math.round(totals.kcal)}</ThemedText>
              <ThemedText themeColor="textSecondary">kcal eaten</ThemedText>
            </View>
            <View style={[styles.macros, { borderTopColor: theme.separator }]}>
              <Macro label="Protein" grams={totals.protein_g} />
              <Macro label="Carbs" grams={totals.carbs_g} />
              <Macro label="Fat" grams={totals.fat_g} />
            </View>
          </ThemedView>

          {pendingDelete ? (
            <ThemedView type="backgroundElement" style={styles.undo}>
              <ThemedText>{pendingDelete.kind === 'meal' ? 'Meal deleted.' : 'Workout deleted.'}</ThemedText>
              <Pressable accessibilityRole="button" onPress={undoDelete}>
                <ThemedText type="linkPrimary">Undo</ThemedText>
              </Pressable>
            </ThemedView>
          ) : null}
          {deleteError ? <ThemedText themeColor="danger">{deleteError}</ThemedText> : null}
          {meals.isError ? <ThemedText themeColor="danger">{meals.error.message}</ThemedText> : null}
          {workouts.isError ? <ThemedText themeColor="danger">{workouts.error.message}</ThemedText> : null}

          {active ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={planned ? 'Workout ready' : 'Workout in progress'}
              accessibilityHint={planned ? 'Opens the workout you set up' : 'Opens the workout you are logging'}
              onPress={() => router.push('/workout')}>
              <ThemedView type="energySoft" style={styles.inProgress}>
                <ThemedText type="smallBold" themeColor="energy">
                  {planned ? 'Workout ready' : 'Workout in progress'}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {planned ? 'Tap to start when you are.' : 'Tap to keep logging.'}
                </ThemedText>
              </ThemedView>
            </Pressable>
          ) : null}

          {meals.isPending || workouts.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {nothing ? (
            <ThemedView type="backgroundElement" style={styles.empty}>
              <ThemedText type="heading">Nothing logged yet</ThemedText>
              <ThemedText themeColor="textSecondary">Meals and workouts you log today show up here, in order.</ThemedText>
              <Button label="Log food" icon="fork.knife" onPress={() => router.navigate('/food')} />
              <Button label="Start workout" icon="dumbbell" kind="secondary" onPress={() => router.navigate('/train')} />
            </ThemedView>
          ) : null}

          {entries.map((entry) =>
            entry.kind === 'workout' ? (
              <WorkoutRow
                key={`w-${entry.workout.id}`}
                workout={entry.workout}
                onPress={() => router.push({ pathname: '/workout-edit', params: { id: entry.workout.id } })}
                onSameAsLastTime={() => repeat(entry.workout)}
                sameDisabled={active}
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
                    <ThemedText type="heading">{capitalize(entry.meal.meal_type)}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {timeOf(entry.meal.eaten_at)} · {Math.round(sumNutrients(entry.meal.meal_items).kcal)} kcal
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
                      <ThemedText type="small" themeColor="textSecondary" style={styles.itemKcal}>
                        {Math.round(item.kcal)} kcal
                      </ThemedText>
                    </View>
                  ))}
                </Pressable>
                {/* A sibling of the tappable body, so tapping the menu never opens the editor. */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`More for ${entry.meal.meal_type}`}
                  hitSlop={Spacing.two}
                  onPress={() =>
                    Alert.alert(capitalize(entry.meal.meal_type), undefined, [
                      { text: 'Edit', onPress: () => openForEdit(entry.meal) },
                      { text: 'Delete', style: 'destructive', onPress: () => startDelete({ kind: 'meal', meal: entry.meal }) },
                      { text: 'Cancel', style: 'cancel' },
                    ])
                  }
                  style={styles.more}>
                  <SymbolView
                    name={{ ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' }}
                    tintColor={theme.textSecondary}
                    size={20}
                  />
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

/** One macro on the calorie card: grams over its name. */
function Macro({ label, grams }: { label: string; grams: number }) {
  return (
    <View style={styles.macro}>
      <ThemedText type="smallBold" style={styles.macroValue}>
        {Math.round(grams)} g
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  kcalLine: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  macros: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.three },
  macro: { flex: 1, gap: Spacing.half },
  macroValue: { fontSize: 17, fontVariant: ['tabular-nums'] },
  mealCard: { borderRadius: Radius.card },
  mealBody: { padding: Spacing.three, gap: Spacing.two },
  more: { position: 'absolute', top: Spacing.three, right: Spacing.three, padding: Spacing.one },
  inProgress: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.one },
  undo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.card,
  },
  empty: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two },
  mealHeader: { paddingRight: Spacing.five, gap: Spacing.half },
  item: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.three },
  itemText: { flex: 1 },
  itemKcal: { fontVariant: ['tabular-nums'] },
});
