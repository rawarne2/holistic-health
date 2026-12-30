import { weightChart, type ChartPoint, type TrendPoint, type WeightUnit } from '@hh/shared';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { axisDay, chartLabel } from '@/lib/weight-text';

const PLOT_HEIGHT = 140;
const LINE = 2;
const END_DOT = 8;
/** The chart's small text grows with the text size up to here, so the plot keeps its room. */
const MOST_SCALE = 1.6;
const LABEL_HEIGHT = 16;

/** Smaller dots for more weights, so a year of them still reads as days. */
const dotSize = (weights: number): number => (weights <= 31 ? 6 : weights <= 100 ? 4 : 3);

type Props = { points: readonly TrendPoint[]; unit: WeightUnit; today: string };

/**
 * The last year of weights: a grey dot for each day and a line for the trend. Drawn with plain Views, since no
 * drawing package is installed. VoiceOver reads it as one sentence; every number is in the list on the weight screen.
 */
export function WeightChartView({ points, unit, today }: Props) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const labelHeight = LABEL_HEIGHT * Math.min(useWindowDimensions().fontScale, MOST_SCALE);
  const chart = weightChart(points, today, unit);
  if (!chart) return null;

  const { ticks, dots, line } = chart;
  const place = ({ x, y }: ChartPoint) => ({ left: x * width, top: (1 - y) * PLOT_HEIGHT });
  const size = dotSize(dots.length);
  const end = line.at(-1);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={chartLabel(chart, unit, today)} style={styles.chart}>
      <View style={styles.row}>
        {/* Half a label taller than the plot at each end, so every label is centered on its line. */}
        <View style={[styles.ticks, { height: PLOT_HEIGHT + labelHeight }]}>
          {[...ticks].reverse().map((tick) => (
            <ThemedText key={tick} themeColor="textSecondary" maxFontSizeMultiplier={MOST_SCALE} style={styles.label}>
              {tick}
            </ThemedText>
          ))}
        </View>
        <View style={styles.column}>
          <View
            onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
            style={[styles.plot, { marginVertical: labelHeight / 2 }]}>
            {ticks.map((tick, i) => (
              <View
                key={tick}
                style={[
                  styles.gridline,
                  { backgroundColor: theme.separator, top: (1 - i / (ticks.length - 1)) * PLOT_HEIGHT - StyleSheet.hairlineWidth },
                ]}
              />
            ))}
            {width > 0 ? (
              <>
                {dots.map((dot, i) => {
                  const { left, top } = place(dot);
                  return (
                    <View
                      key={i}
                      style={[
                        styles.dot,
                        { backgroundColor: theme.textSecondary, width: size, height: size, left: left - size / 2, top: top - size / 2 },
                      ]}
                    />
                  );
                })}
                {line.slice(1).map((point, i) => (
                  <Segment key={i} from={place(line[i]!)} to={place(point)} color={theme.accent} pale={point.afterGap} />
                ))}
                {end ? (
                  <View
                    style={[
                      styles.end,
                      {
                        backgroundColor: theme.accent,
                        borderColor: theme.backgroundElement,
                        left: place(end).left - styles.end.width / 2,
                        top: place(end).top - styles.end.height / 2,
                      },
                    ]}
                  />
                ) : null}
              </>
            ) : null}
          </View>
          <View style={styles.days}>
            <ThemedText themeColor="textSecondary" maxFontSizeMultiplier={MOST_SCALE} style={styles.label}>
              {axisDay(chart.from, today)}
            </ThemedText>
            <ThemedText themeColor="textSecondary" maxFontSizeMultiplier={MOST_SCALE} style={styles.label}>
              {chart.to === today ? 'Today' : axisDay(chart.to, today)}
            </ThemedText>
          </View>
        </View>
      </View>
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, styles.legendDot, { backgroundColor: theme.textSecondary }]} />
          <ThemedText type="small" themeColor="textSecondary">
            Each day
          </ThemedText>
        </View>
        <View style={styles.legendItem}>
          <ThemedView type="accent" style={styles.legendLine} />
          <ThemedText type="small" themeColor="textSecondary">
            {chart.hasGap ? 'Trend, paler in long gaps' : 'Trend'}
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

type Place = { left: number; top: number };

/** A straight piece of the line: a thin View as long as the distance, turned around its middle. */
function Segment({ from, to, color, pale }: { from: Place; to: Place; color: string; pale: boolean }) {
  const across = to.left - from.left;
  const down = to.top - from.top;
  // A line's width longer, so the round ends of two pieces meet without a notch.
  const length = Math.hypot(across, down) + LINE;
  return (
    <View
      style={[
        styles.segment,
        {
          backgroundColor: color,
          opacity: pale ? 0.4 : 1,
          width: length,
          left: (from.left + to.left - length) / 2,
          top: (from.top + to.top - LINE) / 2,
          transform: [{ rotate: `${Math.atan2(down, across)}rad` }],
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  chart: { gap: Spacing.one },
  row: { flexDirection: 'row', gap: Spacing.two },
  ticks: { justifyContent: 'space-between', alignItems: 'flex-end' },
  label: { fontSize: 12, lineHeight: LABEL_HEIGHT, fontVariant: ['tabular-nums'] },
  // Room at the right for half of the last dot.
  column: { flex: 1, paddingRight: Spacing.two },
  plot: { height: PLOT_HEIGHT },
  gridline: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  dot: { position: 'absolute', borderRadius: Radius.pill, opacity: 0.7 },
  segment: { position: 'absolute', height: LINE, borderRadius: LINE / 2 },
  end: { position: 'absolute', width: END_DOT + 4, height: END_DOT + 4, borderRadius: Radius.pill, borderWidth: 2 },
  days: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: Spacing.two },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.three, rowGap: Spacing.one, paddingTop: Spacing.one },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  legendDot: { position: 'relative', width: 6, height: 6 },
  legendLine: { width: 16, height: LINE, borderRadius: LINE / 2 },
});
