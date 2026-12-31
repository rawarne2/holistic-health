import { currentWeek, racePlanOn, sessionSummary, weekdayOf, weeklyPlanBack, type PlanSession } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { dayFromKey, dayKey, dayName } from '@/lib/day';
import { planQuery } from '@/lib/plan';
import { WEEKDAY_NAMES } from '@/lib/plan-form';
import { exerciseNames } from '@/lib/plan-logic';

/** The repeating week, Monday first. Each day opens to be edited. One-off moves and skips are not shown here. */
export default function WeeklyPlanScreen() {
  const plan = useQuery(planQuery);
  const today = weekdayOf(dayKey(new Date()));
  const race = plan.data ? racePlanOn(plan.data, dayKey(new Date())) : null;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={() => router.back()}>
            <ThemedText type="linkPrimary">Close</ThemedText>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">Weekly plan</ThemedText>
          <ThemedText themeColor="textSecondary">
            {race
              ? `Waiting while ${race.name} runs. It is back on ${dayName(dayFromKey(weeklyPlanBack(race)))}, with any changes you make here.`
              : 'Repeats every week. Changes start today; past days keep what was planned.'}
          </ThemedText>
          {/* Data first: once loaded, a refresh that fails leaves the week on screen. */}
          {plan.data ? (
            currentWeek(plan.data).map((sessions, index) => (
              <DayRow key={index} weekday={index + 1} sessions={sessions} isToday={!race && index + 1 === today} />
            ))
          ) : plan.isError ? (
            <>
              <ThemedText themeColor="danger">{plan.error.message}</ThemedText>
              <Button label="Try again" kind="secondary" onPress={() => void plan.refetch()} />
            </>
          ) : (
            <ThemedText>Loading…</ThemedText>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function DayRow({ weekday, sessions, isToday }: { weekday: number; sessions: PlanSession[]; isToday: boolean }) {
  const name = WEEKDAY_NAMES[weekday - 1];
  const lines =
    sessions.length > 0
      ? sessions.map((session) => ({ summary: sessionSummary(session), names: exerciseNames(session) }))
      : [{ summary: 'Not set', names: '' }];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, ...(isToday ? ['Today'] : []), ...lines.flatMap(({ summary, names }) => (names ? [summary, names] : [summary]))].join(', ')}
      accessibilityHint="Opens this day to edit it"
      // Not push: a quick double tap would open the day twice.
      onPress={() => router.navigate({ pathname: '/plan-day', params: { weekday: String(weekday) } })}
      style={({ pressed }) => (pressed ? styles.pressed : null)}>
      <ThemedView type="backgroundElement" style={styles.row}>
        <View style={styles.rowHeader}>
          <ThemedText type="heading">{name}</ThemedText>
          {isToday ? (
            <ThemedText type="smallBold" themeColor="accent">
              Today
            </ThemedText>
          ) : null}
        </View>
        {lines.map(({ summary, names }, index) => (
          <View key={index}>
            <ThemedText type={names ? 'smallBold' : 'small'} themeColor={names ? 'text' : 'textSecondary'}>
              {summary}
            </ThemedText>
            {names ? (
              <ThemedText type="small" themeColor="textSecondary">
                {names}
              </ThemedText>
            ) : null}
          </View>
        ))}
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', paddingHorizontal: Spacing.four, paddingTop: Spacing.three },
  content: { padding: Spacing.four, gap: Spacing.three },
  row: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.one },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pressed: { opacity: 0.7 },
});
