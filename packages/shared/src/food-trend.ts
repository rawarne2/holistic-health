/**
 * What was eaten week by week, beside the targets. It only shows: nothing here may suggest or change a target, and a
 * week above or below one is neither good nor bad.
 */
import { ticksFor } from "./chart";
import { weekFood, type ReviewDay, type WeekReview } from "./weekly-review";

export const FOOD_TREND = {
  /** Finished weeks shown. */
  weeks: 12,
  /** Days with food logged before a week has an average. */
  leastDays: 3,
  /** Weeks with an average before there is a chart: one column says no more than its number. */
  leastWeeks: 2,
} as const;

export type FoodDay = Pick<ReviewDay, "day" | "eaten" | "target">;

/** `average` and `target` are null when too few days had food logged to say. */
export type FoodWeek = Pick<WeekReview, "start" | "end" | "daysLogged" | "average" | "target">;

/** Whole weeks of days, Monday first, as one row a week, oldest first, from the first week with food logged. */
export function foodWeeks(days: readonly FoodDay[]): FoodWeek[] {
  const weeks = Array.from({ length: Math.floor(days.length / 7) }, (_, i): FoodWeek => {
    const its = days.slice(i * 7, i * 7 + 7);
    const food = weekFood(its);
    const enough = food.daysLogged >= FOOD_TREND.leastDays;
    return { start: its[0]!.day, end: its[6]!.day, ...food, ...(enough ? {} : { average: null, target: null }) };
  });
  const first = weeks.findIndex((week) => week.daysLogged > 0);
  return first < 0 ? [] : weeks.slice(first);
}

export type FoodMeasure = "kcal" | "protein_g";

export type FoodTrendChart = {
  /** See `ticksFor`. The first is always 0, so a column twice as tall is twice as much. */
  ticks: number[];
  /** One for each week: how tall, and where its target is, 0 to 1 from the bottom. */
  columns: { height: number | null; target: number | null }[];
};

/** The weeks as columns, or null while there are too few to compare. */
export function foodTrendChart(weeks: readonly FoodWeek[], measure: FoodMeasure): FoodTrendChart | null {
  if (weeks.filter((week) => week.average).length < FOOD_TREND.leastWeeks) return null;
  const values = weeks.map(({ average, target }) => ({ height: average?.[measure] ?? null, target: target?.[measure] ?? null }));
  const ticks = ticksFor([0, ...values.flatMap(({ height, target }) => [height ?? 0, target ?? 0])], 1);
  const top = ticks.at(-1)!;
  const share = (value: number | null) => (value === null ? null : value / top);
  return { ticks, columns: values.map(({ height, target }) => ({ height: share(height), target: share(target) })) };
}
