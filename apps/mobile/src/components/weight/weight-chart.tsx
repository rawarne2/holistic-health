import { weightChart, type TrendPoint, type WeightUnit } from '@hh/shared';
import { StyleSheet, View } from 'react-native';

import { LegendItem } from '@/components/chart/chart-frame';
import { LINE, LineChartView } from '@/components/chart/line-chart';
import { ThemedView } from '@/components/themed-view';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { chartLabel } from '@/lib/weight-text';

type Props = { points: readonly TrendPoint[]; unit: WeightUnit; today: string };

/**
 * The last year of weights: a grey dot for each day and a line for the trend. VoiceOver reads it as one sentence;
 * every number is in the list on the weight screen.
 */
export function WeightChartView({ points, unit, today }: Props) {
  const theme = useTheme();
  const chart = weightChart(points, today, unit);
  if (!chart) return null;
  return (
    <LineChartView
      chart={chart}
      label={chartLabel(chart, unit, today)}
      today={today}
      tickText={String}
      quietDots
      legend={
        <>
          <LegendItem mark={<View style={[styles.dot, { backgroundColor: theme.textSecondary }]} />}>Each day</LegendItem>
          <LegendItem mark={<ThemedView type="accent" style={styles.line} />}>
            {chart.hasGap ? 'Trend, paler in long gaps' : 'Trend'}
          </LegendItem>
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  dot: { width: 6, height: 6, borderRadius: Radius.pill, opacity: 0.7 },
  line: { width: 16, height: LINE, borderRadius: LINE / 2 },
});
