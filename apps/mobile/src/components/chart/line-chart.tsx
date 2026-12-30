import type { ChartPoint, LineChart } from '@hh/shared';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChartFrame, PLOT_HEIGHT } from '@/components/chart/chart-frame';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { axisDay } from '@/lib/weight-text';

/** The thickness of a line, here and in a legend. */
export const LINE = 2;
const END_DOT = 8;

/** Smaller dots for more of them, so a year still reads as days. */
const dotSize = (dots: number): number => (dots <= 31 ? 6 : dots <= 100 ? 4 : 3);

type Props = {
  chart: LineChart;
  label: string;
  today: string;
  tickText: (tick: number) => string;
  /** Grey dots, for a line that does not run through them. */
  quietDots?: boolean;
  legend?: ReactNode;
};

/** Values over the last year: a dot for each, and a line, paler where it crosses a long gap. */
export function LineChartView({ chart, label, today, tickText, quietDots = false, legend }: Props) {
  const theme = useTheme();
  const { from, to, ticks, dots, line } = chart;
  const size = dotSize(dots.length);
  const end = line.at(-1);

  return (
    <ChartFrame
      label={label}
      ticks={ticks.map(tickText)}
      from={axisDay(from, today)}
      to={to === today ? 'Today' : axisDay(to, today)}
      legend={legend}>
      {(width) => {
        const place = ({ x, y }: ChartPoint) => ({ left: x * width, top: (1 - y) * PLOT_HEIGHT });
        return (
          <>
            {dots.map((dot, i) => {
              const { left, top } = place(dot);
              return (
                <View
                  key={i}
                  style={[
                    styles.dot,
                    quietDots ? { backgroundColor: theme.textSecondary, opacity: 0.7 } : { backgroundColor: theme.accent },
                    { width: size, height: size, left: left - size / 2, top: top - size / 2 },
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
        );
      }}
    </ChartFrame>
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
  dot: { position: 'absolute', borderRadius: Radius.pill },
  segment: { position: 'absolute', height: LINE, borderRadius: LINE / 2 },
  end: { position: 'absolute', width: END_DOT + 4, height: END_DOT + 4, borderRadius: Radius.pill, borderWidth: 2 },
});
