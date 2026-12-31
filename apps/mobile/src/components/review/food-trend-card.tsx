import { FOOD_TREND, foodWeeks, type FoodMeasure, type FoodWeek } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/chip';
import { LoadError } from '@/components/load-error';
import { FoodTrendChartView } from '@/components/review/food-trend-chart';
import { NotInQuietHours } from '@/components/review/not-in-quiet-hours';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TextLink } from '@/components/workout/exercise-choices';
import { Radius, Spacing } from '@/constants/theme';
import { eatenDaysQuery, withDayTargets } from '@/lib/food-trend';
import { weekTitle } from '@/lib/review-text';
import { grouped } from '@/lib/target-text';
import { targetsQuery } from '@/lib/targets';
import { averagedOver, daysLoggedText } from '@/lib/trend-text';

/**
 * Average calories or protein for each of the last weeks beside the targets, up to the week from `newest`. It only
 * shows: over and under look the same, and a week with few days logged is unknown, not low. Hidden in the quiet hours.
 */
export function FoodTrendCard({ newest }: { newest: string }) {
  // Kept here, so they are still as you left them after a visit to another tab.
  const [measure, setMeasure] = useState<FoodMeasure>('kcal');
  const [open, setOpen] = useState(false);
  return (
    <NotInQuietHours>
      <ThemedView type="backgroundElement" style={styles.card}>
        <ThemedText type="heading">Food over time</ThemedText>
        <Weeks newest={newest} measure={measure} onMeasure={setMeasure} open={open} onOpen={setOpen} />
      </ThemedView>
    </NotInQuietHours>
  );
}

type WeeksProps = {
  newest: string;
  measure: FoodMeasure;
  onMeasure: (measure: FoodMeasure) => void;
  /** Whether each week is listed. */
  open: boolean;
  onOpen: (open: boolean) => void;
};

function Weeks({ newest, measure, onMeasure, open, onOpen }: WeeksProps) {
  const days = useQuery(eatenDaysQuery(newest));
  const targets = useQuery(targetsQuery);
  const error = days.error ?? targets.error;
  if (!days.data || !targets.data) {
    return error ? <LoadError message={error.message} /> : <ThemedText themeColor="textSecondary">Loading…</ThemedText>;
  }

  const weeks = foodWeeks(withDayTargets(days.data, targets.data));
  if (weeks.filter((week) => week.average).length < FOOD_TREND.leastWeeks) {
    return (
      <ThemedText themeColor="textSecondary">
        {`Your weekly averages show here once ${FOOD_TREND.leastWeeks} weeks have food logged on ${FOOD_TREND.leastDays} days or more.`}
      </ThemedText>
    );
  }
  return (
    <>
      <View accessibilityRole="tablist" style={styles.chips}>
        <Chip role="tab" label="Calories" selected={measure === 'kcal'} onPress={() => onMeasure('kcal')} />
        <Chip role="tab" label="Protein" selected={measure === 'protein_g'} onPress={() => onMeasure('protein_g')} />
      </View>
      <FoodTrendChartView weeks={weeks} measure={measure} />
      <ThemedText type="small" themeColor="textSecondary">
        {`Each column is a week: the average ${measure === 'kcal' ? 'calories' : 'grams of protein'} a day over the ${averagedOver(weeks)} days with food logged.`}
      </ThemedText>
      {open ? [...weeks].reverse().map((week) => <WeekRow key={week.start} week={week} />) : null}
      <TextLink label={open ? 'Hide the weeks' : 'Show each week'} onPress={() => onOpen(!open)} />
    </>
  );
}

function WeekRow({ week: { start, end, daysLogged, average, target } }: { week: FoodWeek }) {
  return (
    <View accessible style={styles.row}>
      <View style={styles.part}>
        <ThemedText>{weekTitle(start, end)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {daysLoggedText(daysLogged)}
        </ThemedText>
      </View>
      {average ? (
        <View style={styles.part}>
          <ThemedText type="smallBold" style={styles.numbers}>{`${grouped(average.kcal)} kcal, ${grouped(average.protein_g)} g`}</ThemedText>
          {target ? (
            <ThemedText type="small" themeColor="textSecondary" style={styles.target}>
              {`Target ${grouped(target.kcal)} kcal, ${grouped(target.protein_g)} g`}
            </ThemedText>
          ) : null}
        </View>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          Not enough days to average
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Radius.card, gap: Spacing.three },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.two },
  part: { flexShrink: 1 },
  numbers: { fontSize: 16, lineHeight: 24, fontVariant: ['tabular-nums'] },
  target: { fontVariant: ['tabular-nums'] },
});
