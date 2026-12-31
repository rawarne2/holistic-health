import { plannedSetsText, type PlanExercise } from '@hh/shared';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { TextLink } from '@/components/workout/exercise-choices';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { displayName } from '@/lib/exercise-name';
import { spokenSets } from '@/lib/plan-logic';

/** Exercises of a long workout listed before "Show all". */
const SHOWN = 5;

/** What is in a planned workout: each exercise with its sets and reps. A tap opens the exercise's details. */
export function PlannedExercises({ exercises }: { exercises: PlanExercise[] }) {
  const [all, setAll] = useState(false);
  // One more than fits is simply shown: a link in its place would save nothing.
  const long = exercises.length > SHOWN + 1;
  return (
    <View>
      {/* The same exercise can be planned twice, so its place is the key. */}
      {(long && !all ? exercises.slice(0, SHOWN) : exercises).map((planned, index) => (
        <ExerciseRow key={index} planned={planned} />
      ))}
      {long ? (
        <View style={styles.toggle}>
          <TextLink label={all ? 'Show fewer' : `Show all ${exercises.length} exercises`} onPress={() => setAll(!all)} />
        </View>
      ) : null}
    </View>
  );
}

function ExerciseRow({ planned: { exercise, ...sets } }: { planned: PlanExercise }) {
  const theme = useTheme();
  const name = displayName(exercise.name);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${spokenSets(sets, exercise.kind)}`}
      accessibilityHint="Shows the muscles, equipment and steps"
      // Not push: a quick double tap would open it twice.
      onPress={() => router.navigate({ pathname: '/exercise', params: { id: exercise.id } })}
      style={({ pressed }) => [styles.open, { borderTopColor: theme.separator }, pressed ? styles.pressed : null]}>
      <View style={styles.row}>
        <ThemedText style={styles.name}>{name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.sets}>
          {plannedSetsText(sets, exercise.kind)}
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
  open: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.5 },
  // Wraps, so a long name or a large text size puts the sets under the name.
  row: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.two },
  name: { flexShrink: 1 },
  sets: { fontVariant: ['tabular-nums'] },
  toggle: { paddingTop: Spacing.two, alignItems: 'flex-start' },
});
