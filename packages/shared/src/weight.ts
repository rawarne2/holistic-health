/**
 * Body weight, logged by hand and only if you want to. The number to look at is the trend, since single days go up
 * and down, mostly with water. Nothing here may change the targets, the plan or the weekly review.
 */
import { daysBetween, lineChart, type LineChart } from "./chart";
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

/** At least this much from top to bottom, so ordinary daily changes look as small as they are. */
const LEAST_SPAN: Record<WeightUnit, number> = { kg: 5, lb: 10 };
/** Days without a weight before the line is marked as crossing a gap. */
const GAP_DAYS = 14;
/** The trend is smooth, so points nearer than this share of the width add nothing. */
const LINE_STEP = 1 / 120;

/** The last year of weights (the dots) and their trend (the line), ready to draw, or null when there are none in it. */
export function weightChart(points: readonly TrendPoint[], today: string, unit: WeightUnit): LineChart | null {
  const inUnit = (kg: number) => (unit === "lb" ? lbFromKg(kg) : kg);
  return lineChart(
    points.map(({ day, weight_kg, trend_kg }) => ({ day, value: inUnit(weight_kg), line: inUnit(trend_kg) })),
    today,
    { leastSpan: LEAST_SPAN[unit], gapDays: GAP_DAYS, lineStep: LINE_STEP },
  );
}
