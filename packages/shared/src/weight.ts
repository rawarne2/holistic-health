/**
 * Body weight, logged by hand and only if you want to. The number to look at is the trend, since single days go up
 * and down, mostly with water. Nothing here may change the targets, the plan or the weekly review.
 */
import { addDaysToKey } from "./plan";
import { kgFromLb, lbFromKg } from "./targets";
import type { WeightUnit } from "./workout";

/** One weight on one local day, "YYYY-MM-DD". Always kept in kg. */
export type WeightEntry = { day: string; weight_kg: number };
/** A weight with the trend as of that day. */
export type TrendPoint = WeightEntry & { trend_kg: number };

/** The same limits as `body_weights` and `daily_targets`. */
export const WEIGHT_LIMITS_KG = { least: 35, most: 300 } as const;

const round = (value: number, decimals: number): number => Math.round(value * 10 ** decimals) / 10 ** decimals;

/** A weight in a unit, to one decimal, which is what is shown. */
export function weightIn(kg: number, unit: WeightUnit): number {
  return round(unit === "lb" ? lbFromKg(kg) : kg, 1);
}

/**
 * A typed weight in kg, with a decimal point or comma, or null if it is not a number. Rounded to a tenth of its unit,
 * then kept to four decimals of a kg, so `weightIn` gives back what was typed. Check `inWeightLimits` too.
 */
export function parseWeight(text: string, unit: WeightUnit): number | null {
  const trimmed = text.trim();
  if (!/^\d+([.,]\d*)?$/.test(trimmed)) return null;
  const typed = round(Number(trimmed.replace(",", ".")), 1);
  return round(unit === "lb" ? kgFromLb(typed) : typed, 4);
}

export function inWeightLimits(kg: number): boolean {
  return kg >= WEIGHT_LIMITS_KG.least && kg <= WEIGHT_LIMITS_KG.most;
}

const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
const daysBetween = (from: string, to: string): number => dayNumber(to) - dayNumber(from);

/** A weight counts half as much for every week that has passed since. */
const HALF_LIFE_DAYS = 7;

/**
 * The trend on each day with a weight: the average of every weight so far, where one counts half as much for each
 * week of age. Going by age and not by position, it needs no weight on the days between, and after a long gap the
 * old weights hardly count.
 */
export function weightTrend(entries: readonly WeightEntry[]): TrendPoint[] {
  const points: TrendPoint[] = [];
  let sum = 0;
  let count = 0;
  for (const entry of [...entries].sort((a, b) => a.day.localeCompare(b.day))) {
    const last = points.at(-1);
    const fade = last ? 0.5 ** (daysBetween(last.day, entry.day) / HALF_LIFE_DAYS) : 0;
    sum = sum * fade + entry.weight_kg;
    count = count * fade + 1;
    points.push({ ...entry, trend_kg: sum / count });
  }
  return points;
}

const CHANGE_DAYS = 28;
/** How far from four weeks before still counts as "about 4 weeks ago". */
const CHANGE_SLACK = 7;
/** The change is about now, so it needs a weight from the last week. */
const RECENT_DAYS = 7;
/** A trend resting on fewer weights than this in three weeks is still mostly single days. */
const SETTLED = { weights: 3, days: 21 } as const;

/** The trend now less the trend about four weeks before, in kg, or null while there is too little to compare. */
export function weightChange(points: readonly TrendPoint[], today: string): number | null {
  const last = points.at(-1);
  if (!last || daysBetween(last.day, today) > RECENT_DAYS) return null;

  const offBy = (point: TrendPoint) => Math.abs(daysBetween(point.day, last.day) - CHANGE_DAYS);
  let before: TrendPoint | null = null;
  for (const point of points) {
    if (offBy(point) <= CHANGE_SLACK && (!before || offBy(point) < offBy(before))) before = point;
  }

  const settled = ({ day }: TrendPoint) =>
    points.filter((point) => point.day <= day && daysBetween(point.day, day) <= SETTLED.days).length >= SETTLED.weights;
  return before && settled(before) && settled(last) ? last.trend_kg - before.trend_kg : null;
}

/** Where something sits in a chart: 0 to 1 from the left, and 0 to 1 from the bottom. */
export type ChartPoint = { x: number; y: number };

export type WeightChart = {
  /** The first and last day shown. */
  from: string;
  to: string;
  /** Evenly spaced round numbers in the unit, lowest first. The first is the bottom, the last the top. */
  ticks: number[];
  /** Each weight. */
  dots: ChartPoint[];
  /** The trend, joined in order. `afterGap` when the piece leading here crosses a stretch without weights. */
  line: (ChartPoint & { afterGap: boolean })[];
  hasGap: boolean;
};

/** A year, and never less than four weeks, so two weights a day apart do not fill the chart. */
const CHART_DAYS = { most: 364, least: 28 } as const;
/** At least this much from top to bottom, so ordinary daily changes look as small as they are. */
const LEAST_SPAN: Record<WeightUnit, number> = { kg: 5, lb: 10 };
const TICK_STEPS = [1, 2, 5, 10, 20, 50, 100, 200];
const MOST_INTERVALS = 4;
/** Days without a weight before the line is marked as crossing a gap. */
const GAP_DAYS = 14;
/** The trend is smooth, so points nearer than this share of the width add nothing. */
const LINE_STEP = 1 / 120;

function ticksFor(values: number[], leastSpan: number): number[] {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const middle = (low + high) / 2;
  const half = Math.max(high - low, leastSpan) / 2;
  const fit = (step: number) => ({ step, first: Math.floor((middle - half) / step), last: Math.ceil((middle + half) / step) });
  const fits = TICK_STEPS.map(fit);
  const { step, first, last } = fits.find((f) => f.last - f.first <= MOST_INTERVALS) ?? fits.at(-1)!;
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

/** The last year of weights and their trend, ready to draw, or null when there are none in it. */
export function weightChart(points: readonly TrendPoint[], today: string, unit: WeightUnit): WeightChart | null {
  const last = points.at(-1);
  if (!last) return null;
  // A weight saved further east can be dated tomorrow.
  const to = last.day > today ? last.day : today;
  const shown = points.filter((point) => daysBetween(point.day, to) <= CHART_DAYS.most);
  const first = shown[0];
  if (!first) return null;

  const latestStart = addDaysToKey(to, -CHART_DAYS.least);
  const from = first.day < latestStart ? first.day : latestStart;
  const inUnit = (kg: number) => (unit === "lb" ? lbFromKg(kg) : kg);
  const ticks = ticksFor(shown.flatMap((point) => [inUnit(point.weight_kg), inUnit(point.trend_kg)]), LEAST_SPAN[unit]);
  const [low, high] = [ticks[0]!, ticks.at(-1)!];
  const x = (day: string) => daysBetween(from, day) / daysBetween(from, to);
  const y = (kg: number) => (inUnit(kg) - low) / (high - low);

  const line: WeightChart["line"] = [];
  shown.forEach((point, i) => {
    const gapTo = (other: TrendPoint | undefined) => other !== undefined && Math.abs(daysBetween(point.day, other.day)) > GAP_DAYS;
    const afterGap = gapTo(shown[i - 1]);
    const keep = i === 0 || i === shown.length - 1 || afterGap || gapTo(shown[i + 1]) || x(point.day) - line.at(-1)!.x >= LINE_STEP;
    if (keep) line.push({ x: x(point.day), y: y(point.trend_kg), afterGap });
  });

  return {
    from,
    to,
    ticks,
    dots: shown.map((point) => ({ x: x(point.day), y: y(point.weight_kg) })),
    line,
    hasGap: line.some((point) => point.afterGap),
  };
}
