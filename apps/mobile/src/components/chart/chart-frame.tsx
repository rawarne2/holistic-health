import { useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const PLOT_HEIGHT = 140;
/** The chart's small text grows with the text size up to here, so the plot keeps its room. */
const MOST_SCALE = 1.6;
const LABEL_HEIGHT = 16;

type Props = {
  /** The chart in words: VoiceOver reads it as one picture. */
  label: string;
  /** Evenly spaced, lowest first, as they are written at the side. */
  ticks: string[];
  /** Under the left and right ends. */
  from: string;
  to: string;
  /** Where the left end is, 0 to 1 across, when the first thing drawn is further in. */
  fromAt?: number;
  /** Under the chart, such as `LegendItem`s. */
  legend?: ReactNode;
  /** Draws what is inside, once its width is known. */
  children: (width: number) => ReactNode;
};

/**
 * What every chart shares: the numbers at the side, a line across for each, and the days underneath. Charts are drawn
 * with plain Views, since no drawing package is installed.
 */
export function ChartFrame({ label, ticks, from, to, fromAt = 0, legend, children }: Props) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const labelHeight = LABEL_HEIGHT * Math.min(useWindowDimensions().fontScale, MOST_SCALE);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={styles.chart}>
      <View style={styles.row}>
        {/* Half a label taller than the plot at each end, so every label is centered on its line. */}
        <View style={[styles.ticks, { height: PLOT_HEIGHT + labelHeight }]}>
          {[...ticks].reverse().map((tick) => (
            <AxisText key={tick}>{tick}</AxisText>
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
            {width > 0 ? children(width) : null}
          </View>
          <View style={[styles.days, { marginLeft: fromAt * width }]}>
            <AxisText>{from}</AxisText>
            <AxisText>{to}</AxisText>
          </View>
        </View>
      </View>
      {legend ? <View style={styles.legend}>{legend}</View> : null}
    </View>
  );
}

function AxisText({ children }: { children: string }) {
  return (
    <ThemedText themeColor="textSecondary" maxFontSizeMultiplier={MOST_SCALE} style={styles.label}>
      {children}
    </ThemedText>
  );
}

/** A small copy of a mark in the chart, and what it means. */
export function LegendItem({ mark, children }: { mark: ReactNode; children: string }) {
  return (
    <View style={styles.legendItem}>
      {mark}
      <ThemedText type="small" themeColor="textSecondary" style={styles.legendText}>
        {children}
      </ThemedText>
    </View>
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
  days: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: Spacing.two },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.three, rowGap: Spacing.one, paddingTop: Spacing.one },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  legendText: { flexShrink: 1 },
});
