import { trainingChart, type TrainingMeasure, type TrainingWeek } from '@hh/shared';
import { StyleSheet, View } from 'react-native';

import { ChartFrame, LegendItem, PLOT_HEIGHT } from '@/components/chart/chart-frame';
import { LINE } from '@/components/chart/line-chart';
import { useTheme } from '@/hooks/use-theme';
import { monthDay } from '@/lib/review-text';
import { trainingLabel } from '@/lib/training-weeks';

/** Fewer weeks than this take this much room, at the right, so two columns do not stand far apart. */
const LEAST_SLOTS = 4;
const COLUMN = { most: 24, share: 0.7 } as const;
const DASH = 6;

/**
 * A column for each week's sets, from zero. This week is an outline, so it reads as unfinished and not as a drop, and
 * a week with nothing logged is a small dash above the bottom.
 */
export function TrainingWeeksChart({ weeks, measure }: { weeks: readonly TrainingWeek[]; measure: TrainingMeasure }) {
  const theme = useTheme();
  const chart = trainingChart(weeks, measure);
  if (!chart) return null;

  const { ticks, columns } = chart;
  const slots = Math.max(LEAST_SLOTS, columns.length);
  const empty = slots - columns.length;
  const full = { backgroundColor: theme.accent };
  const outline = { backgroundColor: theme.accentSoft, borderColor: theme.accent, borderWidth: 1.5 };
  const dash = { backgroundColor: theme.textSecondary };
  const isOutline = (i: number) => weeks[i]!.soFar && columns[i] !== null;

  return (
    <ChartFrame
      label={trainingLabel(weeks, measure)}
      ticks={ticks.map((tick) => tick.toLocaleString('en-US'))}
      from={monthDay(weeks[0]!.start)}
      to="This week"
      fromAt={empty / slots}
      legend={
        <>
          {columns.some((_, i) => isOutline(i)) ? (
            <LegendItem mark={<View style={[styles.swatch, outline]} />}>This week so far</LegendItem>
          ) : null}
          {columns.some((height) => height === null) ? <LegendItem mark={<View style={[styles.dash, dash]} />}>No workouts logged</LegendItem> : null}
        </>
      }>
      {(width) => {
        const slot = width / slots;
        const column = Math.min(COLUMN.most, slot * COLUMN.share);
        return columns.map((height, i) => {
          const middle = (empty + i + 0.5) * slot;
          return height === null ? (
            <View key={weeks[i]!.start} style={[styles.mark, styles.dash, dash, { left: middle - DASH / 2, bottom: DASH }]} />
          ) : (
            <View
              key={weeks[i]!.start}
              style={[
                styles.mark,
                styles.column,
                isOutline(i) ? outline : full,
                // Zero sets is still a mark on the bottom: there was a workout.
                { left: middle - column / 2, width: column, height: Math.max(LINE, height * PLOT_HEIGHT) },
              ]}
            />
          );
        });
      }}
    </ChartFrame>
  );
}

const styles = StyleSheet.create({
  mark: { position: 'absolute' },
  column: { bottom: 0, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  dash: { width: DASH, height: LINE, borderRadius: LINE / 2 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
});
