import { isActive, isPlanned, sumNutrients, targetForDay, trayItemFromLogged, type Run } from '@hh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { AddToDay } from '@/components/day/add-to-day';
import { CheckInCard } from '@/components/day/check-in-card';
import { GettingStartedCard } from '@/components/day/getting-started';
import { NutrientsLink } from '@/components/day/nutrients-link';
import { PlanCards } from '@/components/day/plan-cards';
import { TotalsCard } from '@/components/day/totals-card';
import { IconButton } from '@/components/icon-button';
import { ReviewReady } from '@/components/review/review-ready';
import { RunRow } from '@/components/run/run-row';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WorkoutRow } from '@/components/workout/workout-row';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { newTrayKey, useTray } from '@/ctx/tray';
import { newWorkoutKey, useWorkout } from '@/ctx/workout';
import { useWorkoutBarSpace } from '@/hooks/use-bar-space';
import { useDistanceUnit } from '@/hooks/use-distance-unit';
import { useFavorites } from '@/hooks/use-favorites';
import { useGettingStarted } from '@/hooks/use-getting-started';
import { addDays, clampToToday, dayFromKey, dayKey, dayName, dayRange, isToday } from '@/lib/day';
import { todayWith } from '@/lib/getting-started-logic';
import { deleteMeal, mealsQuery, type Meal } from '@/lib/meals';
import { planQuery } from '@/lib/plan';
import { closedNames, loggedOnDay } from '@/lib/plan-logic';
import { dayRunsQuery, deleteRun, RUNS_KEY } from '@/lib/runs';
import { targetsQuery } from '@/lib/targets';
import { deleteWorkout, workoutsBetween, type LoggedWorkout } from '@/lib/workouts';

const UNDO_MS = 5000;
/** How far (in points) a horizontal swipe must travel before it changes the day. */
const SWIPE_PT = 60;

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A meal card in one sentence, e.g. "Lunch, 12:40 PM, 700 calories: lentil soup, protein shake". */
const spokenMeal = (meal: Meal) =>
  `${capitalize(meal.meal_type)}, ${timeOf(meal.eaten_at)}, ${Math.round(sumNutrients(meal.meal_items).kcal)} calories: ${meal.meal_items.map((item) => item.name).join(', ')}`;

// Every screen that saves or deletes a workout invalidates ['workouts'], which refreshes every day already loaded.
const workoutsQuery = (date: Date) => ({
  queryKey: ['workouts', 'day', dayKey(date)],
  queryFn: () => {
    const { start, end } = dayRange(date);
    return workoutsBetween(new Date(start), new Date(end));
  },
});

// What a pending delete is removing. All kinds share the one 5-second undo window.
type DeleteTarget = { kind: 'meal'; meal: Meal } | { kind: 'workout'; workout: LoggedWorkout } | { kind: 'run'; run: Run };
const targetId = (target: DeleteTarget) =>
  target.kind === 'meal' ? target.meal.id : target.kind === 'workout' ? target.workout.id : target.run.id;
const DELETED: Record<DeleteTarget['kind'], string> = { meal: 'Meal deleted.', workout: 'Workout deleted.', run: 'Run deleted.' };

type Props = {
  /** The day to show. Only its calendar day counts, never its time. */
  date: Date;
  /** Called with the day a swipe moves to (never past today). */
  onChangeDate: (date: Date) => void;
  /**
   * The Today tab's extras, shown only while the day is today: the running or ready workout card,
   * the plan's cards, Same as last time, Log food and Start workout in the empty state, Set daily targets before you have any,
   * and Getting started for a new account.
   */
  showTodayExtras: boolean;
  /** Runs before a past day's Add to sends you to the Food tab, e.g. to close the history screen. */
  beforeOpenFood?: () => void;
  /**
   * Shown in the history modal, which covers the tab bar and draws no workout bar or tray bar: the bottom
   * padding then clears only the home indicator. Leave it off in a tab, which keeps room for those bars.
   */
  inModal?: boolean;
};

/** One day's totals and its timeline of meals and workouts, with edit, delete and undo. Swipe for the day before or after. */
export function DayView({ date, onChangeDate, showTodayExtras, beforeOpenFood, inModal = false }: Props) {
  const queryClient = useQueryClient();
  const { tray, dispatch } = useTray();
  const { workout, dispatch: workoutDispatch } = useWorkout();
  const insets = useSafeAreaInsets();
  const workoutBarSpace = useWorkoutBarSpace();
  const onToday = isToday(date);
  const todayExtras = showTodayExtras && onToday;
  const active = isActive(workout);
  const planned = isPlanned(workout);
  const key = dayKey(date);
  const meals = useQuery(mealsQuery(date));
  const workouts = useQuery(workoutsQuery(date));
  const runs = useQuery(dayRunsQuery(date));
  const unit = useDistanceUnit();
  // Not loaded, or failed: the card shows plain totals. Targets never hide the day.
  const targets = useQuery(targetsQuery);
  // The same for the plan: without it the day just shows no planned sessions.
  const plan = useQuery(planQuery);

  const favorites = useFavorites();

  // Getting started, for a new account. `todayWith` says what gives way to what.
  const { steps, putAway } = useGettingStarted(key, todayExtras);
  const [checkInShown, setCheckInShown] = useState(false);
  const first = todayWith(steps, { loaded: meals.isSuccess && workouts.isSuccess && runs.isSuccess, workout: active, checkIn: checkInShown });

  // Finishing a workout clears it before the day's workouts have reloaded. Hold today's plan back until they
  // have, or the session just done would flash up again.
  const [holdPlan, setHoldPlan] = useState(active);
  if (active && !holdPlan) setHoldPlan(true);
  else if (!active && holdPlan && !workouts.isFetching) setHoldPlan(false);

  // The day before is the likeliest next stop (a swipe right), so load it ahead.
  // Keyed by the day, so a new Date for the same day loads nothing.
  useEffect(() => {
    const before = addDays(dayFromKey(key), -1);
    void queryClient.prefetchQuery(mealsQuery(before));
    void queryClient.prefetchQuery(workoutsQuery(before));
    void queryClient.prefetchQuery(dayRunsQuery(before));
  }, [key, queryClient]);

  // A right swipe goes a day back, a left swipe a day forward (never past today). It only takes over a
  // clearly horizontal drag, so vertical scrolling keeps working. Runs on the JS thread: it changes React state.
  const swipe = usePanGesture({
    activeOffsetX: [-24, 24],
    failOffsetY: [-12, 12],
    runOnJS: true,
    onDeactivate: (event) => {
      if (event.canceled) return;
      if (event.translationX > SWIPE_PT) onChangeDate(addDays(date, -1));
      else if (event.translationX < -SWIPE_PT && !onToday) onChangeDate(clampToToday(addDays(date, 1)));
    },
  });

  // A deleted entry disappears at once but is only removed for real after the undo window.
  const [pendingDelete, setPendingDelete] = useState<DeleteTarget | null>(null);
  const undoWindow = useRef<{ target: DeleteTarget; timeout: ReturnType<typeof setTimeout> } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // A delete error belongs to the day it happened on: moving to another day clears it.
  useEffect(() => {
    setDeleteError(null);
  }, [key]);

  /** Ends the undo window early, returning the entry it was holding, if any. */
  function endUndoWindow(): DeleteTarget | null {
    const open = undoWindow.current;
    if (!open) return null;
    clearTimeout(open.timeout);
    undoWindow.current = null;
    return open.target;
  }

  async function removeForReal(target: DeleteTarget) {
    try {
      if (target.kind === 'meal') await deleteMeal(target.meal.id);
      else if (target.kind === 'workout') await deleteWorkout(target.workout.id);
      else await deleteRun(target.run.id);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete that entry.');
    }
    setPendingDelete((current) => (current && targetId(current) === targetId(target) ? null : current));
    if (target.kind === 'meal') {
      await queryClient.invalidateQueries({ queryKey: ['meals'] });
      await queryClient.invalidateQueries({ queryKey: ['foods'] });
    } else {
      await queryClient.invalidateQueries({ queryKey: target.kind === 'workout' ? ['workouts'] : RUNS_KEY });
    }
  }

  // Leaving the view (closing a history screen) ends the undo window: the delete goes through, not lost.
  // Runs only on unmount; what it calls touches only refs, stable setters and the query client.
  useEffect(
    () => () => {
      const target = endUndoWindow();
      if (target) void removeForReal(target);
    },
    [],
  );

  function startDelete(target: DeleteTarget) {
    setDeleteError(null);
    const previous = endUndoWindow();
    if (previous) void removeForReal(previous); // only one undo at a time
    // Don't leave the tray editing a meal that is going away. Undo brings the meal back but leaves the tray
    // cleared; tap the meal again to edit it.
    if (target.kind === 'meal' && tray.editingMealId === target.meal.id) dispatch({ type: 'clear' });
    setPendingDelete(target);
    const timeout = setTimeout(() => {
      undoWindow.current = null;
      void removeForReal(target);
    }, UNDO_MS);
    undoWindow.current = { target, timeout };
  }

  function undoDelete() {
    endUndoWindow();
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
  const visibleRuns = (runs.data ?? []).filter((run) => run.id !== deletedId);
  const runNames = plan.data ? closedNames(plan.data, visibleRuns) : null;
  const totals = sumNutrients(visibleMeals.flatMap((meal) => meal.meal_items));

  // One timeline, earliest first, by when the meal was eaten or the workout or run started.
  type Entry = ({ kind: 'meal'; meal: Meal } | { kind: 'workout'; workout: LoggedWorkout } | { kind: 'run'; run: Run }) & { at: number };
  const entries: Entry[] = [
    ...visibleMeals.map((meal): Entry => ({ kind: 'meal', meal, at: new Date(meal.eaten_at).getTime() })),
    ...visibleWorkouts.map((logged): Entry => ({ kind: 'workout', workout: logged, at: new Date(logged.started_at).getTime() })),
    ...visibleRuns.map((run): Entry => ({ kind: 'run', run, at: new Date(run.started_at).getTime() })),
  ].sort((a, b) => a.at - b.at);

  // On today the running or ready card stands in for the empty state.
  const nothing = meals.isSuccess && workouts.isSuccess && runs.isSuccess && entries.length === 0 && !(todayExtras && active);

  return (
    <ScrollView
      style={styles.scroll}
      // In a tab, clear the tab bar, and the workout bar when it shows.
      // In the history modal none of those bars is drawn, so only the home indicator needs clearing.
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: insets.bottom + (inModal ? 0 : BottomTabInset + workoutBarSpace) + Spacing.four },
      ]}>
      <GestureDetector gesture={swipe}>
        {/* Fills at least the visible area, so a swipe below a short day still counts. */}
        <View style={styles.content}>
          <TotalsCard
            totals={totals}
            target={targetForDay(targets.data ?? [], key)}
            onSetTargets={todayExtras && first.targetsLink && targets.isSuccess && targets.data.length === 0 ? () => router.push('/targets') : undefined}>
            <NutrientsLink day={key} meals={visibleMeals} without={deletedId} />
          </TotalsCard>

          {pendingDelete ? (
            <ThemedView type="backgroundElement" style={styles.undo}>
              <ThemedText>{DELETED[pendingDelete.kind]}</ThemedText>
              <Pressable accessibilityRole="button" onPress={undoDelete}>
                <ThemedText type="linkPrimary">Undo</ThemedText>
              </Pressable>
            </ThemedView>
          ) : null}
          {deleteError ? <ThemedText themeColor="danger">{deleteError}</ThemedText> : null}
          {meals.isError ? <ThemedText themeColor="danger">{meals.error.message}</ThemedText> : null}
          {workouts.isError ? <ThemedText themeColor="danger">{workouts.error.message}</ThemedText> : null}
          {runs.isError ? <ThemedText themeColor="danger">{runs.error.message}</ThemedText> : null}

          {todayExtras && active ? (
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

          {todayExtras && first.weekReady ? <ReviewReady today={key} /> : null}
          {todayExtras && !active && workouts.data && runs.data ? (
            <CheckInCard key={`check-in-${key}`} today={key} workouts={workouts.data} runs={runs.data} onShown={setCheckInShown} />
          ) : null}

          {plan.data && workouts.data && runs.data && (!onToday || (todayExtras && !holdPlan)) ? (
            <PlanCards key={key} day={key} plan={plan.data} logged={loggedOnDay(visibleWorkouts, visibleRuns)} today={onToday} />
          ) : null}

          {meals.isPending || workouts.isPending || runs.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {nothing ? (
            onToday ? (
              <ThemedView type="backgroundElement" style={styles.empty}>
                <ThemedText type="heading">Nothing logged yet</ThemedText>
                <ThemedText themeColor="textSecondary">Meals, workouts and runs you log today show up here, in order.</ThemedText>
                {todayExtras ? (
                  <>
                    <Button label="Log food" icon="fork.knife" onPress={() => router.navigate('/food')} />
                    <Button label="Start workout" icon="dumbbell" kind="secondary" onPress={() => router.navigate('/train')} />
                  </>
                ) : null}
              </ThemedView>
            ) : (
              <ThemedView type="backgroundElement" style={styles.empty}>
                <ThemedText themeColor="textSecondary">Nothing logged on {dayName(date)}.</ThemedText>
              </ThemedView>
            )
          ) : null}

          {entries.map((entry) =>
            entry.kind === 'run' ? (
              unit ? (
                <RunRow
                  key={`r-${entry.run.id}`}
                  run={entry.run}
                  plannedName={runNames?.get(entry.run.id) ?? null}
                  unit={unit}
                  onDelete={() => startDelete({ kind: 'run', run: entry.run })}
                />
              ) : null
            ) : entry.kind === 'workout' ? (
              <WorkoutRow
                key={`w-${entry.workout.id}`}
                workout={entry.workout}
                onPress={() => router.push({ pathname: '/workout-edit', params: { id: entry.workout.id } })}
                // Hidden on a past day: Same as last time sets up a workout for now, which belongs on today.
                onSameAsLastTime={todayExtras ? () => repeat(entry.workout) : undefined}
                sameDisabled={active}
                onDelete={() => startDelete({ kind: 'workout', workout: entry.workout })}
              />
            ) : (
              <ThemedView key={`m-${entry.meal.id}`} type="backgroundElement" style={styles.mealCard}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${spokenMeal(entry.meal)}${favorites.meal(entry.meal)?.on ? ', favorite' : ''}`}
                  accessibilityHint="Opens this entry to edit"
                  onPress={() => openForEdit(entry.meal)}
                  style={({ pressed }) => [styles.mealBody, pressed ? styles.pressed : null]}>
                  <View style={styles.mealHeader}>
                    <ThemedText type="heading">{capitalize(entry.meal.meal_type)}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {timeOf(entry.meal.eaten_at)} · {Math.round(sumNutrients(entry.meal.meal_items).kcal)} kcal
                      {favorites.meal(entry.meal)?.on ? ' · Favorite' : ''}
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
                <View style={styles.more}>
                  <IconButton
                    icon={{ ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' }}
                    label={`More for ${entry.meal.meal_type}`}
                    onPress={() => {
                      const favorite = favorites.meal(entry.meal);
                      Alert.alert(
                        capitalize(entry.meal.meal_type),
                        undefined,
                        [
                          { text: 'Edit', onPress: () => openForEdit(entry.meal) },
                          ...(favorite ? [{ text: favorite.on ? 'Remove from favorites' : 'Add to favorites', onPress: favorite.toggle }] : []),
                          { text: 'Delete', style: 'destructive', onPress: () => startDelete({ kind: 'meal', meal: entry.meal }) },
                          { text: 'Cancel', style: 'cancel' },
                        ],
                        // Android shows three buttons at most: there a tap outside stands in for Cancel.
                        { cancelable: true },
                      );
                    }}
                  />
                </View>
              </ThemedView>
            ),
          )}

          {first.steps.length > 0 ? <GettingStartedCard steps={first.steps} onPutAway={putAway} /> : null}

          {onToday ? null : <AddToDay date={date} beforeOpenFood={beforeOpenFood} />}
        </View>
      </GestureDetector>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  // The day header sits above the scroll view, so the top needs only the usual gap.
  content: { flex: 1, paddingHorizontal: Spacing.four, paddingTop: Spacing.three, gap: Spacing.three },
  mealCard: { borderRadius: Radius.card },
  mealBody: { padding: Spacing.three, gap: Spacing.two },
  // Where the workout and plan cards have theirs, so the menus line up down the page.
  more: { position: 'absolute', top: Spacing.two, right: Spacing.two },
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
  pressed: { opacity: 0.6 },
  // As tall as the item's name, so the two share a baseline.
  itemKcal: { lineHeight: 24, fontVariant: ['tabular-nums'] },
});
