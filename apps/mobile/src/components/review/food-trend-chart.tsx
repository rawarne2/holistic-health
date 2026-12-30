import { foodTrendChart, type FoodMeasure, type FoodWeek } from '@hh/shared';
import { StyleSheet, View } from 'react-native';

import { ChartFrame, LegendItem, PLOT_HEIGHT } from '@/components/chart/chart-frame';
import { LINE } from '@/components/chart/line-chart';
import { useTheme } from '@/hooks/use-theme';
import { monthDay } from '@/lib/review-text';
import { grouped } from '@/lib/target-text';
import { foodTrendLabel } from '@/lib/trend-text';

/** Fewer weeks than this take this much room, at the right, so two columns do not stand far apart. */
const LEAST_SLOTS = 4;
const COLUMN = { most: 24, share: 0.7 } as const;
const DASH = 6;

/**
 * A column for each week's average, from zero, and a line for the target it had. A week with too few days logged is a
 * small dash above the bottom, so it never looks like eating nothing. Over the target looks the same as under it.
 */
export function FoodTrendChartView({ weeks, measure }: { weeks: readonly FoodWeek[]; measure: FoodMeasure }) {
  const theme = useTheme();
  const chart = foodTrendChart(weeks, measure);
  if (!chart) return null;

  const { ticks, columns } = chart;
  const slots = Math.max(LEAST_SLOTS, columns.length);
  const empty = slots - columns.length;
  const target = { backgroundColor: theme.text };
  const dash = { backgroundColor: theme.textSecondary };

  return (
    <ChartFrame
      label={foodTrendLabel(weeks, measure)}
      ticks={ticks.map(grouped)}
      from={monthDay(weeks[0]!.start)}
      to={monthDay(weeks.at(-1)!.end)}
      fromAt={empty / slots}
      legend={
        <>
          <LegendItem mark={<View style={[styles.swatch, { backgroundColor: theme.accent }]} />}>Your average</LegendItem>
          {columns.some((column) => column.target !== null) ? (
            <LegendItem mark={<View style={[styles.line, target]} />}>Your target</LegendItem>
          ) : null}
          {columns.some((column) => column.height === null) ? (
            <LegendItem mark={<View style={[styles.dash, dash]} />}>Fewer than 3 days logged</LegendItem>
          ) : null}
        </>
      }>
      {(width) => {
        const slot = width / slots;
        const column = Math.min(COLUMN.most, slot * COLUMN.share);
        return columns.map(({ height, target: at }, i) => {
          const left = (empty + i) * slot;
          const middle = left + slot / 2;
          return (
            <View key={weeks[i]!.start} style={StyleSheet.absoluteFill}>
              {height === null ? (
                <View style={[styles.mark, styles.dash, dash, { left: middle - DASH / 2, bottom: DASH }]} />
              ) : (
                <View
                  style={[
                    styles.mark,
                    styles.column,
                    { backgroundColor: theme.accent, left: middle - column / 2, width: column, height: height * PLOT_HEIGHT },
                  ]}
                />
              )}
              {/* As wide as its week, so the same target reads as one line and a new one as a step. A little over, so no seam shows. */}
              {at === null ? null : (
                <View style={[styles.mark, target, { left, width: slot + 0.5, height: LINE, bottom: at * PLOT_HEIGHT - LINE / 2 }]} />
              )}
            </View>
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
  swatch: { width: 8, height: 8, borderRadius: 2 },
  line: { width: 16, height: LINE },
});
