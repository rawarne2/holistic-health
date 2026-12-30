import { muscleLabel, setsIn, trainedGroups, TRAINING_WEEKS, trainingWeeks, type TrainingMeasure, type TrainingWeek } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/chip';
import { TrainingWeeksChart } from '@/components/review/training-weeks-chart';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TextLink } from '@/components/workout/exercise-choices';
import { formatSets } from '@/components/workout/muscle-summary';
import { Radius, Spacing } from '@/constants/theme';
import { weekTitle } from '@/lib/review-text';
import { trainingWeeksQuery, weekLine } from '@/lib/training-weeks';

/** Muscle groups listed before "Show all". */
const SHOWN = 5;

/**
 * Sets in each of the last weeks, all together or for one muscle group. It only shows: more and fewer look the same.
 * Not here until there are two weeks to look at, nor when they cannot be loaded. It is about training, so it stays in
 * the quiet hours.
 */
export function TrainingWeeksCard({ today }: { today: string }) {
  const workouts = useQuery(trainingWeeksQuery(today));
  const [chosen, setChosen] = useState<TrainingMeasure>('all');
  const [allGroups, setAllGroups] = useState(false);
  const [open, setOpen] = useState(false);

  const weeks = trainingWeeks(workouts.data ?? [], today);
  if (weeks.filter((week) => week.workouts > 0).length < TRAINING_WEEKS.leastWeeks) return null;
  const groups = trainedGroups(weeks);
  // A deleted workout can take the chosen group with it.
  const measure = chosen !== 'all' && groups.includes(chosen) ? chosen : 'all';
  // The chosen one stays in sight when new workouts move it down the list.
  const shown = groups.filter((group, i) => allGroups || i < SHOWN || group === measure);

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="heading">Training by week</ThemedText>
      <View accessibilityRole="tablist" style={styles.chips}>
        <Chip role="tab" label="All" selected={measure === 'all'} onPress={() => setChosen('all')} />
        {shown.map((group) => (
          <Chip key={group} role="tab" label={muscleLabel(group)} selected={measure === group} onPress={() => setChosen(group)} />
        ))}
      </View>
      {shown.length < groups.length ? <TextLink label={`Show all ${groups.length} muscle groups`} onPress={() => setAllGroups(true)} /> : null}
      <TrainingWeeksChart weeks={weeks} measure={measure} />
      <ThemedText type="small" themeColor="textSecondary">
        {`Each column is the sets of a week, Monday to Sunday, without warm-ups.${
          measure === 'all' ? '' : ' A set that mainly works another muscle group counts as half.'
        }`}
      </ThemedText>
      {open ? [...weeks].reverse().map((week) => <WeekRow key={week.start} week={week} measure={measure} />) : null}
      <TextLink label={open ? 'Hide the weeks' : 'Show each week'} onPress={() => setOpen(!open)} />
    </ThemedView>
  );
}

function WeekRow({ week, measure }: { week: TrainingWeek; measure: TrainingMeasure }) {
  const sets = setsIn(week, measure);
  return (
    <View accessible style={styles.row}>
      <View style={styles.part}>
        <ThemedText>{weekTitle(week.start, week.end)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {weekLine(week)}
        </ThemedText>
      </View>
      {week.workouts > 0 ? <ThemedText type="smallBold" style={styles.sets}>{`${formatSets(sets)} ${sets === 1 ? 'set' : 'sets'}`}</ThemedText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  // Wraps, so a large text size puts the sets under their week.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.two },
  part: { flexShrink: 1 },
  sets: { fontSize: 16, lineHeight: 24, fontVariant: ['tabular-nums'] },
});
