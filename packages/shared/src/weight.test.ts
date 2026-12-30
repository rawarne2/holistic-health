import { describe, expect, it } from "vitest";

import { addDaysToKey } from "./plan";
import { inWeightLimits, parseWeight, weightChange, weightChart, weightIn, weightTrend, type WeightEntry } from "./weight";

const kg = (day: string, weight_kg: number): WeightEntry => ({ day, weight_kg });
/** One weight a day for `days` days from `start`. */
const daily = (start: string, days: number, weight: (i: number) => number): WeightEntry[] =>
  Array.from({ length: days }, (_, i) => kg(addDaysToKey(start, i), weight(i)));

describe("parseWeight", () => {
  it("reads a decimal point or a comma", () => {
    expect(parseWeight("72.5", "kg")).toBe(72.5);
    expect(parseWeight(" 72,5 ", "kg")).toBe(72.5);
    expect(parseWeight("72.", "kg")).toBe(72);
    expect(parseWeight("200", "lb")).toBe(90.7185);
  });

  it("rounds to a tenth of the unit it was typed in", () => {
    expect(parseWeight("72.46", "kg")).toBe(72.5);
    expect(parseWeight("165.25", "lb")).toBe(parseWeight("165.3", "lb"));
  });

  it.each(["", " ", ".", "abc", "-70", "7 0", "70.5.1", "1e2"])("is null for %j", (text) => {
    expect(parseWeight(text, "kg")).toBeNull();
  });

  it("gives every weight typed in pounds back unchanged", () => {
    for (let tenths = 772; tenths <= 6613; tenths++) {
      const typed = tenths / 10;
      const saved = parseWeight(String(typed), "lb")!;
      expect(inWeightLimits(saved)).toBe(true);
      expect(weightIn(saved, "lb")).toBe(typed);
    }
  });
});

describe("inWeightLimits", () => {
  it("is 35 to 300 kg, both included", () => {
    expect([34.9, 35, 300, 300.1].map(inWeightLimits)).toEqual([false, true, true, false]);
    expect(["77.1", "77.2", "661.3", "661.4"].map((text) => inWeightLimits(parseWeight(text, "lb")!))).toEqual([false, true, true, false]);
  });
});

describe("weightTrend", () => {
  it("starts at the first weight, and is empty without one", () => {
    expect(weightTrend([])).toEqual([]);
    expect(weightTrend([kg("2026-12-01", 80)])).toEqual([{ day: "2026-12-01", weight_kg: 80, trend_kg: 80 }]);
  });

  it("counts a weight half as much for every week of age", () => {
    const [, second, third] = weightTrend([kg("2026-12-01", 80), kg("2026-12-08", 82), kg("2026-12-15", 81)]);
    expect(second!.trend_kg).toBeCloseTo((80 / 2 + 82) / 1.5, 10); // 81.33
    expect(third!.trend_kg).toBeCloseTo((80 / 4 + 82 / 2 + 81) / 1.75, 10); // 81.14
  });

  it("lets go of old weights after a long gap", () => {
    const [, after] = weightTrend([kg("2026-09-01", 80), kg("2026-11-10", 90)]); // ten weeks
    expect(after!.trend_kg).toBeCloseTo((80 / 1024 + 90) / (1 + 1 / 1024), 10); // 89.99
  });

  it("moves little on one unusual day", () => {
    const points = weightTrend([...daily("2026-11-01", 30, () => 80), kg("2026-12-01", 82)]);
    expect(points.at(-1)!.trend_kg - 80).toBeGreaterThan(0.1);
    expect(points.at(-1)!.trend_kg - 80).toBeLessThan(0.25);
  });

  it("puts the days in order, whatever order they come in", () => {
    const entries = [kg("2026-12-15", 81), kg("2026-12-01", 80), kg("2026-12-08", 82)];
    expect(weightTrend(entries).map((point) => point.day)).toEqual(["2026-12-01", "2026-12-08", "2026-12-15"]);
    expect(entries[0]!.day).toBe("2026-12-15");
  });
});

describe("weightChange", () => {
  it("is the trend now less the trend four weeks before", () => {
    // Falling 0.05 kg a day for ten weeks, long enough for the trend to follow at a steady distance.
    const points = weightTrend(daily("2026-10-01", 70, (i) => 80 - i * 0.05));
    expect(weightChange(points, "2026-12-09")).toBeCloseTo(-1.4, 1);
  });

  it("works for someone who logs once a week", () => {
    const points = weightTrend(Array.from({ length: 8 }, (_, i) => kg(addDaysToKey("2026-11-01", i * 7), 70)));
    expect(weightChange(points, "2026-12-20")).toBeCloseTo(0, 10);
  });

  it("uses the nearest day when there is no weight exactly four weeks before", () => {
    const entries = daily("2026-11-01", 45, (i) => 70 + i * 0.1).filter(({ day }) => day !== "2026-11-17"); // last: Dec 15
    const points = weightTrend(entries);
    const before = points.find((point) => point.day === "2026-11-16")!;
    expect(weightChange(points, "2026-12-15")).toBeCloseTo(points.at(-1)!.trend_kg - before.trend_kg, 10);
  });

  it("is null while there is too little to compare", () => {
    expect(weightChange([], "2026-12-30")).toBeNull();
    expect(weightChange(weightTrend(daily("2026-12-10", 20, () => 70)), "2026-12-29")).toBeNull(); // no weight that old
    // One weight four weeks ago is a single day, not a trend.
    expect(weightChange(weightTrend([kg("2026-12-01", 70), ...daily("2026-12-20", 10, () => 70)]), "2026-12-29")).toBeNull();
    // And so is one weight now.
    expect(weightChange(weightTrend([...daily("2026-11-20", 12, () => 70), kg("2026-12-29", 70)]), "2026-12-29")).toBeNull();
  });

  it("is null once the last weight is more than a week old", () => {
    const points = weightTrend(daily("2026-11-01", 40, () => 70)); // last: Dec 10
    expect(weightChange(points, "2026-12-17")).toBeCloseTo(0, 10);
    expect(weightChange(points, "2026-12-18")).toBeNull();
  });
});

describe("weightChart", () => {
  const chart = (entries: WeightEntry[], today: string, unit: "lb" | "kg" = "kg") => weightChart(weightTrend(entries), today, unit);

  it("is null without a weight in the last year", () => {
    expect(chart([], "2026-12-30")).toBeNull();
    expect(chart([kg("2025-06-01", 70)], "2026-12-30")).toBeNull();
  });

  it("puts one weight at the right of a four-week chart, inside a calm scale", () => {
    const one = chart([kg("2026-12-30", 70)], "2026-12-30")!;
    expect(one).toMatchObject({ from: "2026-12-02", to: "2026-12-30", hasGap: false });
    expect(one.dots).toEqual([{ x: 1, y: 0.5 }]);
    expect(one.line).toEqual([{ x: 1, y: 0.5, afterGap: false }]);
    expect(one.ticks.at(-1)! - one.ticks[0]!).toBeGreaterThanOrEqual(5);
  });

  it("draws two weights by their days and values", () => {
    const two = chart([kg("2026-12-16", 70), kg("2026-12-30", 72)], "2026-12-30")!;
    const [low, high] = [two.ticks[0]!, two.ticks.at(-1)!];
    expect(two.dots.map((dot) => dot.x)).toEqual([0.5, 1]);
    expect(two.dots[0]!.y).toBeCloseTo((70 - low) / (high - low), 10);
    expect(two.line).toHaveLength(2);
    expect(two.line[1]!.y).toBeCloseTo(((70 / 4 + 72) / 1.25 - low) / (high - low), 10);
  });

  it("ends today, even when the last weight is older", () => {
    const old = chart([kg("2026-11-20", 70), kg("2026-12-10", 70)], "2026-12-30")!;
    expect(old).toMatchObject({ from: "2026-11-20", to: "2026-12-30" });
    expect(old.dots.at(-1)!.x).toBe(0.5);
  });

  it("ends on a weight dated after today, saved further east", () => {
    expect(chart([kg("2026-12-31", 70)], "2026-12-30")!.to).toBe("2026-12-31");
  });

  it("marks where the line crosses more than two weeks without a weight", () => {
    const gap = chart([kg("2026-11-01", 70), kg("2026-11-15", 70), kg("2026-12-30", 70)], "2026-12-30")!;
    expect(gap.line.map((point) => point.afterGap)).toEqual([false, false, true]);
    expect(gap.hasGap).toBe(true);
  });

  it("shows a year at most, with every dot and a thinner line that keeps its ends", () => {
    const entries = daily("2025-10-01", 456, (i) => 80 + Math.sin(i / 20) * 3); // to Dec 30, 2026
    const year = chart(entries, "2026-12-30")!;
    expect(year.from).toBe("2025-12-31");
    expect(year.dots).toHaveLength(365);
    expect(year.line.length).toBeLessThanOrEqual(122);
    expect(year.line[0]!.x).toBe(0);
    expect(year.line.at(-1)!.x).toBe(1);
    // The trend already knows the weights before the chart starts.
    expect(year.line[0]!.y).not.toBeCloseTo(year.dots[0]!.y, 3);
  });

  it.each([
    [70, 70],
    [60.2, 71.9],
    [35, 300],
  ])("keeps %d to %d kg inside three to five round, even ticks", (low, high) => {
    for (const unit of ["kg", "lb"] as const) {
      const { ticks, dots } = chart([kg("2026-12-01", low), kg("2026-12-02", high)], "2026-12-30", unit)!;
      expect(ticks.length).toBeGreaterThanOrEqual(3);
      expect(ticks.length).toBeLessThanOrEqual(5);
      const step = ticks[1]! - ticks[0]!;
      ticks.forEach((tick, i) => expect(tick).toBe(ticks[0]! + i * step));
      for (const { y } of dots) {
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1);
      }
    }
  });
});
