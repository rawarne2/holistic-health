/** Where things sit in a chart, worked out apart from the drawing: used by every chart in the app. */
import { addDaysToKey } from "./plan";

const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
/** Whole days from one local day to another, both "YYYY-MM-DD". */
export const daysBetween = (from: string, to: string): number => dayNumber(to) - dayNumber(from);

const MOST_INTERVALS = 4;

/** 1, 2, 5, 10, 20, 50 and so on, times `unit`: far enough that a mistyped number still finds a step that fits. */
const roundSteps = (unit: number): number[] => Array.from({ length: 12 }, (_, i) => unit * 10 ** i).flatMap((ten) => [ten, 2 * ten, 5 * ten]);
const NUMBER_STEPS = [0.5, ...roundSteps(1)];
/** Steps in seconds that read well on a clock: quarter and half minutes, then minutes, then hours. */
export const TIME_STEPS = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, ...roundSteps(3600)];

/**
 * Evenly spaced round numbers around `values`, lowest first and five at most: the first is the bottom of the chart,
 * the last the top. They cover at least `leastSpan`, so a small change does not fill the chart, and never go below zero.
 */
export function ticksFor(values: readonly number[], leastSpan: number, steps: readonly number[] = NUMBER_STEPS): number[] {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const span = Math.max(high - low, leastSpan);
  const from = Math.max(0, (low + high - span) / 2);
  for (const step of steps) {
    const [first, last] = [Math.floor(from / step), Math.ceil((from + span) / step)];
    if (last - first <= MOST_INTERVALS) return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
  }
  return [];
}

/** 0 to 1 from the left, and 0 to 1 from the bottom. */
export type ChartPoint = { x: number; y: number };

export type LineChart = {
  /** The first and last day shown. */
  from: string;
  to: string;
  /** See `ticksFor`. */
  ticks: number[];
  /** Each value. */
  dots: ChartPoint[];
  /** The line, joined in order. `afterGap` when the piece leading here crosses a long stretch without values. */
  line: (ChartPoint & { afterGap: boolean })[];
  hasGap: boolean;
};

/** `line` is where the line passes on that day, when that is not through the value itself. */
type DayValue = { day: string; value: number; line?: number };

type LineChartOptions = {
  leastSpan: number;
  /** Days without a value before the line is marked as crossing a gap. */
  gapDays: number;
  steps?: readonly number[];
  /** Leaves out points of the line nearer than this share of the width, for a line too smooth to need them. */
  lineStep?: number;
};

/** A year, and never less than four weeks, so two values a day apart do not fill the chart. */
const CHART_DAYS = { most: 364, least: 28 } as const;

/** The last year of `points`, oldest first, ready to draw, or null when there are none in it. */
export function lineChart(points: readonly DayValue[], today: string, { leastSpan, gapDays, steps, lineStep = 0 }: LineChartOptions): LineChart | null {
  const last = points.at(-1);
  if (!last) return null;
  // Something saved further east can be dated tomorrow.
  const to = last.day > today ? last.day : today;
  const shown = points.filter((point) => daysBetween(point.day, to) <= CHART_DAYS.most).map((point) => ({ ...point, line: point.line ?? point.value }));
  const first = shown[0];
  if (!first) return null;

  const latestStart = addDaysToKey(to, -CHART_DAYS.least);
  const from = first.day < latestStart ? first.day : latestStart;
  const ticks = ticksFor(shown.flatMap(({ value, line }) => [value, line]), leastSpan, steps);
  const [low, high] = [ticks[0]!, ticks.at(-1)!];
  const x = (day: string) => daysBetween(from, day) / daysBetween(from, to);
  const y = (value: number) => (value - low) / (high - low);

  const line: LineChart["line"] = [];
  shown.forEach((point, i) => {
    const gapTo = (other: DayValue | undefined) => other !== undefined && Math.abs(daysBetween(point.day, other.day)) > gapDays;
    const afterGap = gapTo(shown[i - 1]);
    const keep = i === 0 || i === shown.length - 1 || afterGap || gapTo(shown[i + 1]) || x(point.day) - line.at(-1)!.x >= lineStep;
    if (keep) line.push({ x: x(point.day), y: y(point.line), afterGap });
  });

  return {
    from,
    to,
    ticks,
    dots: shown.map((point) => ({ x: x(point.day), y: y(point.value) })),
    line,
    hasGap: line.some((point) => point.afterGap),
  };
}
