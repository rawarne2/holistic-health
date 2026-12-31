import { describe, expect, it } from "vitest";

import { foodTrendChart, foodWeeks, type FoodDay } from "./food-trend";
import { addDaysToKey } from "./plan";
import type { TargetNumbers } from "./targets";
import { weekReview } from "./weekly-review";

const target = (kcal: number, protein_g = 150): TargetNumbers => ({ kcal, protein_g, carbs_g: 250, fat_g: 70 });
/** A week from its Monday: what was eaten each day, null for a day with nothing logged. */
const week = (monday: string, kcals: (number | null)[], its: TargetNumbers | null = target(2350)): FoodDay[] =>
  Array.from({ length: 7 }, (_, i) => {
    const kcal = kcals[i] ?? null;
    return { day: addDaysToKey(monday, i), eaten: kcal === null ? null : { kcal, protein_g: kcal / 20 }, target: its };
  });

describe("foodWeeks", () => {
  it("averages only the days with food logged, and says how many", () => {
    const [only] = foodWeeks(week("2026-12-21", [2000, null, 2200, 2100, null, 1900, 2050]));
    // (2000 + 2200 + 2100 + 1900 + 2050) / 5 = 2050
    expect(only).toEqual({ start: "2026-12-21", end: "2026-12-27", daysLogged: 5, average: { kcal: 2050, protein_g: 103 }, target: { kcal: 2350, protein_g: 150 } });
  });

  it("shows a week with fewer than 3 logged days as not enough, never as low or zero", () => {
    const weeks = foodWeeks([...week("2026-12-07", [2000, 2000, 2000]), ...week("2026-12-14", [900, 1100]), ...week("2026-12-21", [])]);
    expect(weeks.map((w) => [w.daysLogged, w.average?.kcal ?? null, w.target?.kcal ?? null])).toEqual([
      [3, 2000, 2350],
      [2, null, null],
      [0, null, null],
    ]);
  });

  it("uses the targets of the logged days when they changed in the week", () => {
    const days = week("2026-12-21", [2000, 2000, 2000, 2000]).map((day, i) => ({ ...day, target: target(i < 3 ? 2200 : 2400) }));
    expect(foodWeeks(days)[0]!.target!.kcal).toBe(2250); // (3 × 2200 + 2400) / 4
  });

  it("has no target when a logged day had none", () => {
    const days = week("2026-12-21", [2000, 2000, 2000]).map((day, i) => ({ ...day, target: i === 0 ? null : target(2200) }));
    expect(foodWeeks(days)[0]).toMatchObject({ average: { kcal: 2000 }, target: null });
  });

  it("starts at the first week with food logged, and keeps the gaps after it", () => {
    const weeks = foodWeeks([...week("2026-11-30", []), ...week("2026-12-07", [2000]), ...week("2026-12-14", []), ...week("2026-12-21", [2000, 2000, 2000])]);
    expect(weeks.map((w) => w.start)).toEqual(["2026-12-07", "2026-12-14", "2026-12-21"]);
    expect(foodWeeks(week("2026-12-21", []))).toEqual([]);
  });

  it("agrees with the weekly review", () => {
    const days = week("2026-12-21", [1987, 2203, null, 2111, 1899, null, 2307]);
    const review = weekReview(days.map((day) => ({ ...day, workouts: [], runs: [] })), { versions: [], changes: [] });
    const { daysLogged, average, target: its } = review;
    expect(foodWeeks(days)[0]).toMatchObject({ daysLogged, average, target: its });
  });
});

describe("foodTrendChart", () => {
  it("draws columns from zero, with the target of each week on the same scale", () => {
    const weeks = foodWeeks([...week("2026-12-07", [2000, 2000, 2000], target(2400)), ...week("2026-12-14", [900]), ...week("2026-12-21", [2500, 2500, 2500], null)]);
    expect(foodTrendChart(weeks, "kcal")).toEqual({
      ticks: [0, 1000, 2000, 3000],
      columns: [
        { height: 2000 / 3000, target: 2400 / 3000 },
        { height: null, target: null },
        { height: 2500 / 3000, target: null },
      ],
    });
    expect(foodTrendChart(weeks, "protein_g")!.ticks).toEqual([0, 50, 100, 150]);
  });

  it("is null until two weeks have enough days: one column says no more than its number", () => {
    expect(foodTrendChart(foodWeeks(week("2026-12-21", [2000, 2000, 2000])), "kcal")).toBeNull();
    expect(foodTrendChart([], "kcal")).toBeNull();
  });
});
