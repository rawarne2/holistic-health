import { describe, expect, it } from "vitest";

import { climbFromRoute, findSameRun, mergeCopy, newRunFrom, samplesFromRoute, splitsFrom, type HealthCopy, type RoutePoint } from "./run-import";
import type { Run } from "./runs";

const MI = 1609.344;
const at = (clock: string) => `2027-01-07T${clock}:00.000Z`;

const copyOf = (over: Partial<HealthCopy> = {}): HealthCopy => ({
  health_id: "watch-1",
  app: "Apple Watch",
  started_at: at("18:04"),
  distance_m: 5.1 * MI,
  seconds: 2540,
  avg_hr: null,
  max_hr: null,
  climb_m: null,
  indoor: null,
  splits: [],
  split_unit: null,
  ...over,
});
const saved = (id: string, start: string, miles: number, minutes: number, over: Partial<Run> = {}): Run => ({
  id,
  started_at: at(start),
  distance_m: miles * MI,
  seconds: minutes * 60,
  kind: "easy",
  effort: null,
  avg_hr: null,
  max_hr: null,
  climb_m: null,
  indoor: null,
  splits: [],
  split_unit: null,
  note: null,
  source: "typed",
  edited: [],
  effort_skipped: false,
  apps: [],
  ...over,
});
const imported: Partial<Run> = { source: "health", apps: ["Strava"] };

describe("splitsFrom", () => {
  const seconds = (...args: Parameters<typeof splitsFrom>) => splitsFrom(...args).map((split) => split.seconds);

  it("places each mile between samples", () =>
    expect(splitsFrom([{ start: 0, end: 1_000_000, meters: 2 * MI }], [], 2 * MI, "mi")).toEqual([
      { meters: 1609.34, seconds: 500 },
      { meters: 1609.34, seconds: 500 },
    ]));

  it("ends with what is left", () =>
    expect(
      splitsFrom([{ start: 0, end: 500_000, meters: MI }, { start: 500_000, end: 750_000, meters: MI / 2 }], [], 1.5 * MI, "mi"),
    ).toEqual([
      { meters: 1609.34, seconds: 500 },
      { meters: 804.67, seconds: 250 },
    ]));

  it("leaves out a scrap under 1% of a unit", () =>
    expect(splitsFrom([{ start: 0, end: 503_000, meters: 1009 }], [], 1009, "km")).toHaveLength(1));

  it("leaves out a pause between samples", () =>
    expect(
      seconds(
        [{ start: 0, end: 500_000, meters: MI }, { start: 560_000, end: 1_060_000, meters: MI }],
        [{ start: 500_000, end: 560_000 }],
        2 * MI,
        "mi",
      ),
    ).toEqual([500, 500]));

  it("leaves out a pause inside a sample, and counts it once when it is reported twice", () =>
    expect(
      seconds(
        [{ start: 0, end: 1_060_000, meters: 2 * MI }],
        [{ start: 200_000, end: 260_000 }, { start: 210_000, end: 260_000 }],
        2 * MI,
        "mi",
      ),
    ).toEqual([500, 500]));

  it("counts standing still that was not paused", () =>
    expect(
      seconds([{ start: 0, end: 500_000, meters: MI }, { start: 560_000, end: 1_060_000, meters: MI }], [], 2 * MI, "mi"),
    ).toEqual([500, 560]));

  it("takes samples in any order", () =>
    expect(
      seconds([{ start: 500_000, end: 900_000, meters: MI }, { start: 0, end: 500_000, meters: MI }], [], 2 * MI, "mi"),
    ).toEqual([500, 400]));

  it("gives none when the samples miss part of the run, or count some of it twice", () => {
    expect(splitsFrom([{ start: 0, end: 500_000, meters: MI }], [], 3 * MI, "mi")).toEqual([]);
    const twice = { start: 0, end: 500_000, meters: MI };
    expect(splitsFrom([twice, twice], [], MI, "mi")).toEqual([]);
  });

  it("gives none without samples", () => expect(splitsFrom([], [], MI, "mi")).toEqual([]));

  it("gives none rather than a split that took no time", () =>
    expect(splitsFrom([{ start: 0, end: 0, meters: MI }], [], MI, "mi")).toEqual([]));
});

describe("samplesFromRoute", () => {
  it("measures between points, in time order", () => {
    // A thousandth of a degree of latitude is 111.2 m.
    const point = (seconds: number, latitude: number): RoutePoint => ({ at: seconds * 1000, latitude, longitude: 0, altitude: 0 });
    const samples = samplesFromRoute([point(30, 0.001), point(0, 0), point(60, 0.002)]);
    expect(samples.map(({ start, end }) => [start, end])).toEqual([[0, 30_000], [30_000, 60_000]]);
    for (const { meters } of samples) expect(meters).toBeCloseTo(111.2, 1);
  });
});

describe("climbFromRoute", () => {
  const route = (altitudes: number[]) => altitudes.map((altitude, i): RoutePoint => ({ at: i * 1000, latitude: 0, longitude: 0, altitude }));

  it("does not count noise", () => {
    expect(climbFromRoute(route(Array.from({ length: 20 }, (_, i) => 100 + (i % 2))))).toBe(0);
  });

  it("counts a steady climb whole, and each hill of a hilly run", () => {
    expect(climbFromRoute(route(Array.from({ length: 31 }, (_, i) => 100 + i)))).toBe(30);
    expect(climbFromRoute(route([100, 105, 110, 109, 110, 104, 100, 98, 104, 108, 103, 100]))).toBe(20);
  });

  it("is null with too few points", () => expect(climbFromRoute(route([100, 110, 120]))).toBeNull());
});

describe("findSameRun", () => {
  const strava = saved("strava", "18:05", 5.08, 42, imported);

  it.each([
    ["a Strava copy a minute later", strava, true],
    ["typed 5 mi, started 26 minutes later", saved("t", "18:30", 5, 42), true],
    ["typed 5 mi, hours later", saved("t", "20:30", 5, 42), false],
    ["typed 3 mi inside the copy's time", saved("t", "18:10", 3, 25), true],
    ["typed 3 mi, after it", saved("t", "19:00", 3, 25), false],
    ["a second real run from the Watch", saved("w", "18:50", 5, 42, { source: "health", apps: ["Apple Watch"] }), false],
    ["typed 5 mi that already has its copy", saved("t", "19:00", 5, 42, { apps: ["Apple Watch"] }), false],
  ])("%s", (_, run, same) => {
    expect(findSameRun(copyOf(), [run])).toBe(same ? run : null);
  });

  it("prefers a run that overlaps over one that only fits by distance", () => {
    const typed = saved("t", "18:55", 5.1, 42);
    expect(findSameRun(copyOf(), [typed, strava])).toBe(strava);
  });

  it("then takes the nearest start", () => {
    const near = saved("near", "18:40", 5, 42);
    const far = saved("far", "17:10", 5, 42);
    expect(findSameRun(copyOf(), [far, near])).toBe(near);
  });

  it("matches a typed run by its end when the start is off", () => {
    // Typed as 75 minutes from 16:45, ending 18:00; the copy ends at 18:46.
    expect(findSameRun(copyOf(), [saved("t", "16:45", 5, 75)])?.id).toBe("t");
  });

  it("is null with nothing saved", () => expect(findSameRun(copyOf(), [])).toBeNull());
});

describe("mergeCopy", () => {
  const splits = [{ meters: 1609.34, seconds: 500 }, { meters: 1609.34, seconds: 510 }];
  const watch = copyOf({ distance_m: 5.2 * MI, avg_hr: 152, max_hr: 171, splits, split_unit: "mi" });

  it("keeps what was typed and adds the rest, without splits that belong to another distance", () => {
    const typed = saved("t", "18:30", 5, 42, { effort: 7, note: "Windy", kind: "long", edited: ["distance_m", "seconds", "effort"] });
    expect(mergeCopy(typed, watch)).toEqual({
      started_at: at("18:04"),
      distance_m: 5 * MI,
      seconds: 2520,
      kind: "long",
      effort: 7,
      note: "Windy",
      avg_hr: 152,
      max_hr: 171,
      climb_m: null,
      indoor: null,
      splits: [],
      split_unit: null,
    });
  });

  it("keeps the splits when the typed distance is the same", () => {
    const typed = saved("t", "18:30", 5.2, 42, { edited: ["distance_m"] });
    expect(mergeCopy(typed, watch)).toMatchObject({ distance_m: 5.2 * MI, splits, split_unit: "mi", seconds: 2540 });
  });

  it("takes distance, time and splits together from the copy with more in it", () => {
    expect(mergeCopy(saved("s", "18:05", 5.08, 42, imported), watch)).toMatchObject({
      started_at: at("18:04"),
      distance_m: 5.2 * MI,
      seconds: 2540,
      splits,
      avg_hr: 152,
    });
  });

  it("does not mix a climb from one copy with the distance of another", () => {
    const run = saved("w", "18:04", 5.2, 42, { source: "health", apps: ["Apple Watch"], splits, split_unit: "mi", avg_hr: 150 });
    const climbed = mergeCopy(run, copyOf({ climb_m: 26, max_hr: 170 }));
    expect(climbed).toMatchObject({ distance_m: 5.2 * MI, splits, climb_m: null, avg_hr: 150, max_hr: 170 });
  });

  it("never changes an edited field, not even one that was cleared", () => {
    const run = saved("t", "18:30", 5, 42, { edited: ["started_at", "avg_hr"] });
    expect(mergeCopy(run, watch)).toMatchObject({ started_at: at("18:30"), avg_hr: null, max_hr: 171 });
  });
});

describe("newRunFrom", () => {
  it("is an easy run with the copy's numbers, and nothing about where it came from", () => {
    const { health_id: _id, app: _app, ...numbers } = copyOf({ avg_hr: 150 });
    expect(newRunFrom(copyOf({ avg_hr: 150 }))).toEqual({ ...numbers, kind: "easy", effort: null, note: null });
  });
});
