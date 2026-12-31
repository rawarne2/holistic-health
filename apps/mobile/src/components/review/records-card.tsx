import { recordText, type BestSet } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { LoadError } from '@/components/load-error';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TextLink } from '@/components/workout/exercise-choices';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { dayName } from '@/lib/day';
import { recordsQuery } from '@/lib/exercise-history';
import { displayName } from '@/lib/exercise-name';

/** Exercises listed before "Show all". */
const SHOWN = 3;

/**
 * Your best set of each exercise, most recently trained first; a tap opens the exercise over time. Only the numbers:
 * no scores, streaks or praise.
 */
export function RecordsCard() {
  const records = useQuery(recordsQuery);
  const [all, setAll] = useState(false);
  const found = records.data ?? [];

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="heading">Best sets</ThemedText>
      {records.error ? <LoadError message={records.error.message} /> : null}
      {records.isPending ? <ThemedText themeColor="textSecondary">Loading…</ThemedText> : null}
      {records.isSuccess && found.length === 0 ? (
        <ThemedText themeColor="textSecondary">Your best set of each exercise shows here once you log a workout.</ThemedText>
      ) : null}
      {(all ? found : found.slice(0, SHOWN)).map((record) => (
        <RecordRow key={record.exercise.id} {...record} />
      ))}
      {!all && found.length > SHOWN ? <TextLink label={`Show all ${found.length}`} onPress={() => setAll(true)} /> : null}
    </ThemedView>
  );
}

function RecordRow({ exercise, best, at }: BestSet) {
  const theme = useTheme();
  const [name, set, day] = [displayName(exercise.name), recordText(exercise.kind, best), dayName(new Date(at))];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${set}, ${day}`}
      accessibilityHint="Shows this exercise over time"
      onPress={() => router.navigate({ pathname: '/exercise-history', params: { id: exercise.id } })}
      style={({ pressed }) => [styles.open, pressed ? styles.pressed : null]}>
      <View style={styles.row}>
        <View style={styles.name}>
          <ThemedText>{name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {day}
          </ThemedText>
        </View>
        <ThemedText type="smallBold" style={styles.best}>
          {set}
        </ThemedText>
      </View>
      <SymbolView
        name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
        size={14}
        weight="semibold"
        tintColor={theme.textSecondary}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  open: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pressed: { opacity: 0.5 },
  // Wraps, so a large text size puts the set under its name.
  row: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.two },
  name: { flexShrink: 1 },
  best: { fontSize: 16, lineHeight: 24, fontVariant: ['tabular-nums'] },
});
