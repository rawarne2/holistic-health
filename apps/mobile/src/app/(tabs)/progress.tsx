import { addDaysToKey, newestWeek, REVIEW_LIMITS, suggestionFor, targetForDay, weekReview } from '@hh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { IconButton } from '@/components/icon-button';
import { LoadError } from '@/components/load-error';
import { FoodTrendCard } from '@/components/review/food-trend-card';
import { NotInQuietHours } from '@/components/review/not-in-quiet-hours';
import { RecordsCard } from '@/components/review/records-card';
import { SuggestionCard } from '@/components/review/suggestion-card';
import { TrainingWeeksCard } from '@/components/review/training-weeks-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WeightCard } from '@/components/weight/weight-card';
import { WorkoutBar } from '@/components/workout/workout-bar';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { useAskAgain } from '@/hooks/use-ask-again';
import { useWorkoutBarSpace } from '@/hooks/use-bar-space';
import { useDistanceUnit } from '@/hooks/use-distance-unit';
import { useNow } from '@/hooks/use-now';
import { dayKey } from '@/lib/day';
import { planQuery } from '@/lib/plan';
import { answersOf, reviewSeenQuery, saveReviewSeen, suggestionQuery, weekQuery, withTargets } from '@/lib/review';
import { againstTarget, trainingLines, weekTitle } from '@/lib/review-text';
import { grouped } from '@/lib/target-text';
import { targetsQuery } from '@/lib/targets';

/** How many weeks before the newest one the arrows go back. */
const WEEKS_BACK = 8;

/**
 * The weekly review, with at most one suggested change to your targets. Below it, what goes further back:
 * food week by week, your best set of each exercise, and your weight if you log it.
 */
export default function ProgressScreen() {
  const queryClient = useQueryClient();
  const askAgain = useAskAgain();
  const insets = useSafeAreaInsets();
  const workoutBarSpace = useWorkoutBarSpace();
  const focused = useIsFocused();
  const now = useNow();
  const unit = useDistanceUnit();
  const [back, setBack] = useState(0);

  const today = dayKey(now);
  const newest = newestWeek(today, now.getHours());
  const start = addDaysToKey(newest, -7 * back);
  const week = useQuery(weekQuery(start));
  const plan = useQuery(planQuery);
  const targets = useQuery(targetsQuery);
  const suggested = useQuery({ ...suggestionQuery(newest), enabled: back === 0 });

  useFocusEffect(
    useCallback(() => {
      // Later edits change a past week, so it is worked out again on every visit.
      void queryClient.invalidateQueries({ queryKey: ['meals', 'week'] });
      void queryClient.invalidateQueries({ queryKey: ['target-suggestion'] });
      askAgain();
    }, [askAgain, queryClient]),
  );

  // The first look at a new week starts on it, not on an older one left on screen. After that it counts as opened.
  useEffect(() => {
    if (!focused) return;
    void (async () => {
      const seen = await queryClient.fetchQuery(reviewSeenQuery);
      if (seen !== null && seen >= newest) return;
      setBack(0);
      await saveReviewSeen(newest);
      queryClient.setQueryData(reviewSeenQuery.queryKey, newest);
    })().catch(() => {
      // Not remembered on this phone: Today mentions the week again, nothing more.
    });
  }, [focused, newest, queryClient]);

  const error = week.error ?? plan.error ?? targets.error;
  const days = week.data && targets.data ? withTargets(week.data, targets.data) : null;
  const review = days && plan.data ? weekReview(days, plan.data) : null;
  const current = targets.data ? targetForDay(targets.data, today) : null;
  const suggestion =
    back === 0 && days && suggested.data && suggested.data.decision === null
      ? suggestionFor({ days, today, targets: current, answers: current && answersOf(current), quiet: suggested.data.quiet })
      : null;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + BottomTabInset + workoutBarSpace + Spacing.four }]}>
          <ThemedText type="subtitle">Progress</ThemedText>
          <View style={styles.weekRow}>
            <IconButton icon="chevron.left" label="Week before" color="accent" disabled={back >= WEEKS_BACK} onPress={() => setBack(back + 1)} />
            <View style={styles.weekTitle}>
              <ThemedText type="heading">{weekTitle(start, addDaysToKey(start, 6))}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {back === 0 ? 'Your latest week' : `${back} ${back === 1 ? 'week' : 'weeks'} earlier`}
              </ThemedText>
            </View>
            <IconButton icon="chevron.right" label="Week after" color="accent" disabled={back === 0} onPress={() => setBack(back - 1)} />
          </View>

          {error ? <LoadError message={error.message} /> : null}
          {!review && !error ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
          {review ? (
            <>
              <NotInQuietHours>
                <ThemedView type="backgroundElement" style={styles.card}>
                  <ThemedText type="heading">Food</ThemedText>
                  {review.average ? (
                    <>
                      <Fact
                        value={`${grouped(review.average.kcal)} kcal a day`}
                        detail={review.target ? againstTarget(review.average.kcal, review.target.kcal, 'kcal') : null}
                      />
                      <Fact
                        value={`${grouped(review.average.protein_g)} g protein a day`}
                        detail={review.target ? againstTarget(review.average.protein_g, review.target.protein_g, 'g') : null}
                      />
                      <ThemedText type="small" themeColor="textSecondary">
                        {review.daysLogged === 7
                          ? 'Averages over all 7 days.'
                          : `Averages over the ${review.daysLogged} ${review.daysLogged === 1 ? 'day' : 'days'} with food logged. The others are not counted.`}
                      </ThemedText>
                    </>
                  ) : (
                    <ThemedText themeColor="textSecondary">No food was logged this week.</ThemedText>
                  )}
                  {back === 0 && suggested.data?.decision === 'approved' ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      You approved a change to your targets for this week. You can edit them any time in Profile.
                    </ThemedText>
                  ) : null}
                </ThemedView>
              </NotInQuietHours>

              <ThemedView type="backgroundElement" style={styles.card}>
                <ThemedText type="heading">Training</ThemedText>
                {/* Miles until your own unit is known, a moment later. */}
                {trainingLines(review, unit ?? 'mi').map((line, i, { length }) => (
                  <Fact
                    key={line}
                    value={line}
                    detail={review.planned > 0 && i === length - 1 ? `${review.done} of ${review.planned} planned sessions logged` : null}
                  />
                ))}
              </ThemedView>

              {suggestion ? <SuggestionCard key={start} start={start} suggestion={suggestion} /> : null}
              {back === 0 && review.average && review.daysLogged < REVIEW_LIMITS.loggedDays ? (
                <NotInQuietHours>
                  <ThemedText type="small" themeColor="textSecondary">
                    There aren&apos;t enough logged days here to suggest anything, and that&apos;s fine.
                  </ThemedText>
                </NotInQuietHours>
              ) : null}

              <Button
                label="Ask the coach about this week"
                kind="secondary"
                onPress={() =>
                  router.navigate({ pathname: '/coach', params: { draft: `How did my week of ${weekTitle(start, addDaysToKey(start, 6))} go?` } })
                }
              />
            </>
          ) : null}
          {/* From here on it is about longer than a week, so the arrows above change nothing. */}
          <FoodTrendCard newest={newest} />
          <TrainingWeeksCard today={today} />
          <RecordsCard />
          <WeightCard today={today} />
        </ScrollView>
      </SafeAreaView>
      <WorkoutBar />
    </ThemedView>
  );
}

function Fact({ value, detail }: { value: string; detail: string | null }) {
  return (
    <View accessible style={styles.fact}>
      <ThemedText>{value}</ThemedText>
      {detail ? (
        <ThemedText type="small" themeColor="textSecondary">
          {detail}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  weekRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  weekTitle: { flex: 1, alignItems: 'center' },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.two },
  fact: { gap: Spacing.half },
});
