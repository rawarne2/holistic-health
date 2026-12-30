import { describe, expect, it } from "vitest";

import { lineChart, ticksFor, TIME_STEPS } from "./chart";

describe("ticksFor", () => {
  it("gives three to five round, even ticks around the values", () => {
    expect(ticksFor([135, 155], 20)).toEqual([135, 140, 145, 150, 155]);
    expect(ticksFor([133, 155], 20)).toEqual([130, 140, 150, 160]);
    expect(ticksFor([0, 1980, 2350], 1)).toEqual([0, 1000, 2000, 3000]);
    expect(ticksFor([0, 128, 150], 1)).toEqual([0, 50, 100, 150]);
    expect(ticksFor([3.1], 1)).toEqual([2.5, 3, 3.5, 4]);
  });

  it("keeps small changes small: never less than the least span", () => {
    expect(ticksFor([100, 100], 20)).toEqual([90, 95, 100, 105, 110]);
  });

  it("never goes below zero, and keeps the span", () => {
    expect(ticksFor([1], 4)).toEqual([0, 1, 2, 3, 4]);
    expect(ticksFor([0], 4)).toEqual([0, 1, 2, 3, 4]);
  });

  it("uses clock steps for times", () => {
    expect(ticksFor([45, 90], 20, TIME_STEPS)).toEqual([45, 60, 75, 90]);
    expect(ticksFor([1500, 5400], 60, TIME_STEPS)).toEqual([0, 1800, 3600, 5400]);
  });

  it("stays at five ticks at most, however large a mistyped number is", () => {
    expect(ticksFor([5, 99_999_999], 20).length).toBeLessThanOrEqual(5);
    expect(ticksFor([5, 2_000_000_000], 20, TIME_STEPS).length).toBeLessThanOrEqual(5);
  });
});

describe("lineChart", () => {
  const options = { leastSpan: 20, gapDays: 28 };

  it("is null without a point in the last year", () => {
    expect(lineChart([], "2026-12-30", options)).toBeNull();
    expect(lineChart([{ day: "2025-06-01", value: 100 }], "2026-12-30", options)).toBeNull();
  });

  it("puts each point by its day and value, and runs the line through them", () => {
    const chart = lineChart([{ day: "2026-12-16", value: 133 }, { day: "2026-12-30", value: 155 }], "2026-12-30", options)!;
    expect(chart).toMatchObject({ from: "2026-12-02", to: "2026-12-30", ticks: [130, 140, 150, 160], hasGap: false });
    expect(chart.dots).toEqual([{ x: 0.5, y: 3 / 30 }, { x: 1, y: 25 / 30 }]);
    expect(chart.line.map(({ x, y }) => ({ x, y }))).toEqual(chart.dots);
  });

  it("keeps every point of a full year on the line, unless told to thin it", () => {
    const points = Array.from({ length: 360 }, (_, i) => ({ day: new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10), value: 100 }));
    expect(lineChart(points, "2026-12-30", options)!.line).toHaveLength(360);
    expect(lineChart(points, "2026-12-30", { ...options, lineStep: 1 / 120 })!.line.length).toBeLessThanOrEqual(122);
  });

  it("marks the piece that crosses a long gap", () => {
    const chart = lineChart([{ day: "2026-09-01", value: 100 }, { day: "2026-09-29", value: 100 }, { day: "2026-12-30", value: 100 }], "2026-12-30", options)!;
    expect(chart.line.map((point) => point.afterGap)).toEqual([false, false, true]);
    expect(chart.hasGap).toBe(true);
  });
});
