import { bestSets, recordText } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TextLink } from '@/components/workout/exercise-choices';
import { Radius, Spacing } from '@/constants/theme';
import { dayName } from '@/lib/day';
import { displayName } from '@/lib/exercise-name';
import { workoutsBetween } from '@/lib/workouts';

/** Exercises listed before "Show all". */
const SHOWN = 5;

/** The last twelve months. Under ['workouts'], so saving or deleting a workout refreshes it. */
const recordsQuery = {
  queryKey: ['workouts', 'records'] as const,
  queryFn: async () => {
    const now = new Date();
    return bestSets(await workoutsBetween(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()), now));
  },
};

/** Your best set of each exercise, most recently trained first. Only the numbers: no scores, streaks or praise. */
export function RecordsCard() {
  const records = useQuery(recordsQuery);
  const [all, setAll] = useState(false);
  const found = records.data ?? [];

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="heading">Best sets</ThemedText>
      {records.error ? <ThemedText themeColor="danger">{records.error.message}</ThemedText> : null}
      {records.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
      {records.isSuccess && found.length === 0 ? (
        <ThemedText themeColor="textSecondary">Your best set of each exercise shows here once you log a workout.</ThemedText>
      ) : null}
      {(all ? found : found.slice(0, SHOWN)).map(({ exercise, best, at }) => (
        <View key={exercise.id} accessible style={styles.row}>
          <View style={styles.name}>
            <ThemedText>{displayName(exercise.name)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {dayName(new Date(at))}
            </ThemedText>
          </View>
          <ThemedText type="smallBold" style={styles.best}>{recordText(exercise.kind, best)}</ThemedText>
        </View>
      ))}
      {!all && found.length > SHOWN ? <TextLink label={`Show all ${found.length}`} onPress={() => setAll(true)} /> : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  name: { flexShrink: 1 },
  best: { fontSize: 16, lineHeight: 24, fontVariant: ['tabular-nums'] },
});
