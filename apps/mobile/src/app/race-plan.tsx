import { addDaysToKey, currentRacePlan, timeToGo, weeklyPlanBack, weeksOf, type RacePlan, type TrainingPlan } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { LoadError } from '@/components/load-error';
import { WeekCard } from '@/components/race-plan/week-card';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useDistanceUnit } from '@/hooks/use-distance-unit';
import { useNow } from '@/hooks/use-now';
import { dayFromKey, dayKey, dayName, dayRange } from '@/lib/day';
import { planQuery } from '@/lib/plan';
import { endRacePlan } from '@/lib/race-plan';
import { runsBetween } from '@/lib/runs';

/** The dated plan that runs now or comes next, week by week. */
export default function RacePlanScreen() {
  const plan = useQuery(planQuery);
  const today = dayKey(useNow());
  const race = plan.data ? currentRacePlan(plan.data, today) : null;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <SheetHeader onClose={() => router.back()} />
        <ScrollView contentContainerStyle={styles.content}>
          {plan.data && race ? (
            <Weeks key={race.id} plan={plan.data} race={race} today={today} />
          ) : plan.data ? (
            <>
              <ThemedText>No plan is running.</ThemedText>
              <Button label="Start a plan" onPress={() => router.replace('/race-plan-new')} />
            </>
          ) : plan.error ? (
            <LoadError message={plan.error.message} />
          ) : (
            <ThemedText>Loading…</ThemedText>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Weeks({ plan, race, today }: { plan: TrainingPlan; race: RacePlan; today: string }) {
  const queryClient = useQueryClient();
  const unit = useDistanceUnit();
  const weeks = weeksOf(plan, race);
  const current = weeks.find(({ start }) => today <= addDaysToKey(start, 6)) ?? weeks[0];
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const begun = race.starts_on <= today;
  const runs = useQuery({
    queryKey: ['runs', 'plan', race.id, today],
    queryFn: () => runsBetween(new Date(dayRange(dayFromKey(race.starts_on)).start), new Date(dayRange(dayFromKey(today)).end)),
    enabled: begun,
  });
  const loggedIn = (start: string): number | null =>
    runs.data
      ? runs.data
          .filter(({ started_at }) => {
            const day = dayKey(new Date(started_at));
            return start <= day && day <= addDaysToKey(start, 6);
          })
          .reduce((sum, run) => sum + run.distance_m, 0)
      : null;

  const end = useMutation({
    mutationFn: () => endRacePlan(race.id, dayKey(new Date())),
    onSuccess: () => {
      router.back();
      void queryClient.invalidateQueries({ queryKey: planQuery.queryKey });
    },
  });
  function confirmEnd() {
    const text = begun ? 'Your weekly plan applies again from today. Past days keep what was planned.' : 'It has not started yet, so it is deleted.';
    Alert.alert(`End ${race.name}?`, text, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End plan', style: 'destructive', onPress: () => end.mutate() },
    ]);
  }

  const last = race.race_date ?? addDaysToKey(weeklyPlanBack(race), -1);
  function toggle(start: string) {
    setToggled((before) => {
      const next = new Set(before);
      if (!next.delete(start)) next.add(start);
      return next;
    });
  }

  return (
    <>
      <View>
        <ThemedText type="subtitle">{race.name}</ThemedText>
        <ThemedText themeColor="textSecondary">
          {`${race.race_date ? '' : 'Until '}${dayName(dayFromKey(last))} · ${timeToGo(today, last)}`}
        </ThemedText>
        {begun ? null : <ThemedText themeColor="textSecondary">{`Starts ${dayName(dayFromKey(race.starts_on))}`}</ThemedText>}
      </View>
      {unit
        ? weeks.map((week) => (
            <WeekCard
              key={week.start}
              week={week}
              today={today}
              unit={unit}
              logged={loggedIn(week.start)}
              // This week starts open, the others closed; a tap turns either around.
              open={(week.start === current.start) !== toggled.has(week.start)}
              onToggle={() => toggle(week.start)}
            />
          ))
        : null}
      {end.error ? <ThemedText themeColor="danger">{end.error.message}</ThemedText> : null}
      <Button label={end.isPending ? 'Ending…' : 'End plan'} kind="destructive" disabled={end.isPending || end.isSuccess} onPress={confirmEnd} />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
});
