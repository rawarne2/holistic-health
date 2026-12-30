import { bestOver, exerciseChart, exerciseTrend, recordText, type ExerciseKind, type ExerciseWorkout } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { LineChartView } from '@/components/chart/line-chart';
import { SheetHeader } from '@/components/sheet-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useNow } from '@/hooks/use-now';
import { dayKey, dayName } from '@/lib/day';
import { exerciseHistoryQuery, type ExerciseHistory } from '@/lib/exercise-history';
import { displayName } from '@/lib/exercise-name';
import { setsText, tickText, trendCaption, trendLabel } from '@/lib/trend-text';

/** Workouts listed at first, and with each "Show more". */
const LISTED = 10;
const MORE = 40;

/** One exercise over the last twelve months: its best set, a chart, and every workout with its sets. It only shows. */
export default function ExerciseHistoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const history = useQuery(exerciseHistoryQuery(id));

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.container}>
        <SheetHeader onClose={() => router.back()} />
        {history.data ? (
          <History {...history.data} />
        ) : history.error ? (
          <View style={styles.content}>
            <ThemedText themeColor="danger">{history.error.message}</ThemedText>
            <Button label="Try again" kind="secondary" onPress={() => void history.refetch()} />
          </View>
        ) : (
          <ThemedText style={styles.content}>{history.isPending ? 'Loading…' : 'This exercise is no longer here.'}</ThemedText>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function History({ name, kind, workouts }: ExerciseHistory) {
  const today = dayKey(useNow());
  const [listed, setListed] = useState(LISTED);
  const title = displayName(name);
  const trend = exerciseTrend(kind, workouts);
  const chart = trend && exerciseChart(trend, today);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View>
        <ThemedText type="subtitle">{title}</ThemedText>
        <ThemedText themeColor="textSecondary">The last 12 months</ThemedText>
      </View>
      {workouts.length === 0 ? <ThemedText>No workouts with this exercise in this time.</ThemedText> : null}

      <Best kind={kind} workouts={workouts} />
      {trend && chart ? (
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="heading">Over time</ThemedText>
          <LineChartView
            chart={chart}
            label={trendLabel(title, trend, chart, today)}
            today={today}
            tickText={(tick) => tickText(trend.measure, tick)}
          />
          <ThemedText type="small" themeColor="textSecondary">
            {`${trend.unit ? `In ${trend.unit}. ` : ''}${trendCaption(trend)}${chart.hasGap ? ' The line is paler where more than 4 weeks passed.' : ''}`}
          </ThemedText>
        </ThemedView>
      ) : null}

      {workouts.length > 0 ? (
        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedText type="heading">Workouts</ThemedText>
          {workouts.slice(0, listed).map((workout) => (
            <WorkoutRow key={workout.id} kind={kind} workout={workout} />
          ))}
          {workouts.length > listed ? <Button label="Show more" kind="secondary" onPress={() => setListed(listed + MORE)} /> : null}
        </ThemedView>
      ) : null}
    </ScrollView>
  );
}

/** The same best set as on Progress. */
function Best({ kind, workouts }: Pick<ExerciseHistory, 'kind' | 'workouts'>) {
  const record = bestOver(kind, workouts);
  if (!record) return null;
  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="heading">Best set</ThemedText>
      <View accessible>
        <ThemedText style={styles.best}>{recordText(kind, record.best)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {dayName(new Date(record.at))}
        </ThemedText>
      </View>
    </ThemedView>
  );
}

function WorkoutRow({ kind, workout: { started_at, sets } }: { kind: ExerciseKind; workout: ExerciseWorkout }) {
  const { working, warmUps } = setsText(kind, sets);
  return (
    <View accessible>
      <ThemedText type="small" themeColor="textSecondary">
        {dayName(new Date(started_at))}
      </ThemedText>
      <ThemedText style={styles.sets}>{working || (warmUps ? 'Warm-up only' : 'No numbers logged')}</ThemedText>
      {warmUps ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.sets}>
          {`Warm-up: ${warmUps}`}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  best: { fontSize: 28, lineHeight: 34, fontWeight: 700 },
  sets: { fontVariant: ['tabular-nums'] },
});
