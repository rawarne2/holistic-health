import { describe, expect, it } from "vitest";

import type { Exercise, ExerciseKind } from "./exercise";
import { bestOver, bestSets, bestSetOf, exerciseChart, exerciseTrend, recordText, type ExerciseWorkout, type RecordWorkout } from "./records";
import type { SetValues } from "./workout";

const exercise = (name: string, kind: ExerciseKind = "weight_reps"): Exercise => ({ id: name, name, kind, equipment: null, body_part: null, main_muscle: null, secondary_muscles: [], is_mine: false });
const set = (over: Partial<SetValues>): SetValues => ({ reps: null, weight: null, weight_unit: "lb", seconds: null, distance: null, distance_unit: "mi", is_warmup: false, ...over });
const on = (day: string, of: Exercise, ...sets: SetValues[]): RecordWorkout => ({ started_at: `${day}T17:30:00Z`, exercises: [{ exercise: of, sets }] });

const bench = exercise("bench press");

describe("bestSets", () => {
  it("is the heaviest set, then the most reps at that weight, on the day it was first done", () => {
    const found = bestSets([
      on("2026-12-02", bench, set({ weight: 150, reps: 8 }), set({ weight: 155, reps: 5 })),
      on("2026-12-09", bench, set({ weight: 155, reps: 6 }), set({ weight: 145, reps: 12 })),
      on("2026-12-16", bench, set({ weight: 155, reps: 6 })),
    ]);
    expect(found).toEqual([{ exercise: bench, best: set({ weight: 155, reps: 6 }), at: "2026-12-09T17:30:00Z", last: "2026-12-16T17:30:00Z" }]);
  });

  it("compares pounds with kilograms", () => {
    const found = bestSets([on("2026-12-02", bench, set({ weight: 150, reps: 5 })), on("2026-12-09", bench, set({ weight: 70, weight_unit: "kg", reps: 5 }))]);
    expect(found[0]!.best.weight).toBe(70);
  });

  it("leaves out warm-ups and sets with nothing in them", () => {
    expect(bestSets([on("2026-12-02", bench, set({ weight: 200, reps: 1, is_warmup: true }), set({}), set({ weight: 100 }))])).toEqual([]);
  });

  it("knows what counts for each kind of exercise", () => {
    const dips = exercise("dips", "bodyweight");
    const plank = exercise("plank", "hold");
    const run = exercise("run", "cardio");
    const best = (of: Exercise, ...sets: SetValues[]) => bestSets([on("2026-12-02", of, ...sets)])[0]!.best;
    expect(best(dips, set({ reps: 12 }), set({ reps: 15 }))).toMatchObject({ reps: 15 });
    expect(best(dips, set({ reps: 15 }), set({ reps: 6, weight: 25 }))).toMatchObject({ weight: 25 });
    expect(best(plank, set({ seconds: 45 }), set({ seconds: 60 }))).toMatchObject({ seconds: 60 });
    expect(best(run, set({ distance: 3, seconds: 1800 }), set({ distance: 5, distance_unit: "km", seconds: 1700 }))).toMatchObject({ distance_unit: "km" });
    // The same distance, faster.
    expect(best(run, set({ distance: 3, seconds: 1800 }), set({ distance: 3, seconds: 1750 }))).toMatchObject({ seconds: 1750 });
    expect(best(run, set({ seconds: 1200 }), set({ seconds: 1500 }))).toMatchObject({ seconds: 1500 });
  });

  it("lists the most recently trained first, whatever order the workouts come in", () => {
    const squat = exercise("squat");
    const found = bestSets([on("2026-12-09", bench, set({ weight: 150, reps: 5 })), on("2026-12-12", squat, set({ weight: 200, reps: 5 })), on("2026-12-02", squat, set({ weight: 220, reps: 5 }))]);
    expect(found.map((r) => [r.exercise.name, r.at.slice(0, 10)])).toEqual([["squat", "2026-12-02"], ["bench press", "2026-12-09"]]);
  });
});

describe("recordText", () => {
  it.each([
    ["weight_reps", { weight: 155, reps: 6 }, "155 lb × 6"],
    ["weight_reps", { weight: 62.5, weight_unit: "kg", reps: 5 }, "62.5 kg × 5"],
    ["bodyweight", { reps: 15 }, "15 reps"],
    ["bodyweight", { reps: 1 }, "1 rep"],
    ["bodyweight", { weight: 25, reps: 6 }, "+25 lb × 6"],
    ["hold", { seconds: 45 }, "45 sec"],
    ["hold", { seconds: 90 }, "1:30"],
    ["cardio", { distance: 3, seconds: 1830 }, "3 mi in 30:30"],
    ["cardio", { distance: 5, distance_unit: "km" }, "5 km"],
    ["cardio", { seconds: 3725 }, "1:02:05"],
  ] as const)("writes %s %j", (kind, values, text) => {
    expect(recordText(kind, set(values))).toBe(text);
  });
});

describe("recordText of a set that is not complete", () => {
  it.each([
    ["weight_reps", { weight: 155 }, "155 lb"],
    ["weight_reps", { reps: 8 }, "8 reps"],
    ["weight_reps", {}, ""],
    ["hold", {}, ""],
    ["cardio", {}, ""],
  ] as const)("writes what there is of %s %j", (kind, values, text) => {
    expect(recordText(kind, set(values))).toBe(text);
  });
});

/** One workout with the exercise, at 5:30 pm. */
const done = (day: string, ...sets: SetValues[]): ExerciseWorkout => ({ id: day, day, started_at: `${day}T17:30:00Z`, sets });

describe("bestSetOf", () => {
  it("is the heaviest working set, then the most reps", () => {
    const sets = [set({ weight: 185, reps: 1, is_warmup: true }), set({ weight: 155, reps: 5 }), set({ weight: 155, reps: 6 }), set({ weight: 135, reps: 12 })];
    expect(bestSetOf("weight_reps", sets)).toEqual(set({ weight: 155, reps: 6 }));
    expect(bestSetOf("weight_reps", [set({ weight: 95, reps: 10, is_warmup: true })])).toBeNull();
  });
});

describe("bestOver", () => {
  it("is the best set on the day it was first done, as in bestSets", () => {
    const [first, again] = [set({ weight: 155, reps: 6 }), set({ weight: 155, reps: 6 })];
    const workouts = [done("2026-12-16", again), done("2026-12-09", set({ weight: 145, reps: 8 }), first), done("2026-12-02", set({ weight: 155, reps: 5 }))];
    expect(bestOver("weight_reps", workouts)).toEqual({ best: first, at: "2026-12-09T17:30:00Z" });
    const [record] = bestSets(workouts.map(({ started_at, sets }) => ({ started_at, exercises: [{ exercise: bench, sets }] })));
    expect(bestOver("weight_reps", workouts)).toEqual({ best: record!.best, at: record!.at });
    expect(bestOver("weight_reps", [])).toBeNull();
  });
});

describe("exerciseTrend", () => {
  it("is the heaviest working set of each workout, oldest first, whatever its reps", () => {
    const trend = exerciseTrend("weight_reps", [
      done("2026-12-16", set({ weight: 155, reps: 3 }), set({ weight: 135, reps: 12 })),
      done("2026-12-09", set({ weight: 185, reps: 1, is_warmup: true }), set({ weight: 145, reps: 8 })),
    ]);
    expect(trend).toEqual({ measure: "weight", unit: "lb", note: null, points: [{ day: "2026-12-09", value: 145 }, { day: "2026-12-16", value: 155 }] });
  });

  it("puts every weight in the unit used last", () => {
    const trend = exerciseTrend("weight_reps", [done("2026-12-09", set({ weight: 155, reps: 5 })), done("2026-12-16", set({ weight: 70, weight_unit: "kg", reps: 5 }))])!;
    expect(trend.unit).toBe("kg");
    expect(trend.points.map((p) => p.value)).toEqual([70.3, 70]); // 155 lb = 70.31 kg
  });

  it("counts the most reps of a bodyweight exercise, and notes weight that was added", () => {
    const trend = exerciseTrend("bodyweight", [done("2026-12-09", set({ reps: 10 }), set({ reps: 12 })), done("2026-12-16", set({ weight: 25, reps: 6 }), set({ reps: 9 }))]);
    expect(trend).toMatchObject({ measure: "reps", unit: null, note: "added_weight" });
    expect(trend!.points.map((p) => p.value)).toEqual([12, 9]);
  });

  it("is the longest hold in seconds", () => {
    expect(exerciseTrend("hold", [done("2026-12-09", set({ seconds: 45 }), set({ seconds: 60 }))])).toMatchObject({ measure: "seconds", points: [{ value: 60 }] });
  });

  it("is the farthest distance of cardio, leaving out workouts without one", () => {
    const run = (day: string, over: Partial<SetValues>) => done(day, set(over));
    const trend = exerciseTrend("cardio", [run("2026-12-02", { distance: 5, distance_unit: "km", seconds: 1800 }), run("2026-12-09", { seconds: 2400 }), run("2026-12-16", { distance: 3, seconds: 1700 })]);
    // 5 km = 3.107 mi
    expect(trend).toEqual({ measure: "distance", unit: "mi", note: "no_distance", points: [{ day: "2026-12-02", value: 3.11 }, { day: "2026-12-16", value: 3 }] });
  });

  it("is the longest time of cardio that never had a distance", () => {
    expect(exerciseTrend("cardio", [done("2026-12-09", set({ seconds: 1200 }))])).toMatchObject({ measure: "seconds", unit: null, note: null, points: [{ value: 1200 }] });
  });

  it("is null when there is nothing to compare", () => {
    expect(exerciseTrend("weight_reps", [])).toBeNull();
    expect(exerciseTrend("weight_reps", [done("2026-12-09", set({ weight: 95, reps: 10, is_warmup: true }), set({ reps: 5 }))])).toBeNull();
  });
});

describe("exerciseChart", () => {
  it("keeps a 5 lb step small, and a single workout in the middle", () => {
    const chart = exerciseChart({ measure: "weight", unit: "lb", note: null, points: [{ day: "2026-12-30", value: 155 }] }, "2026-12-30")!;
    expect(chart.ticks).toEqual([145, 150, 155, 160, 165]);
    expect(chart.dots).toEqual([{ x: 1, y: 0.5 }]);
  });

  it("uses clock steps for time", () => {
    const points = [{ day: "2026-12-20", value: 45 }, { day: "2026-12-30", value: 90 }];
    expect(exerciseChart({ measure: "seconds", unit: null, note: null, points }, "2026-12-30")!.ticks).toEqual([45, 60, 75, 90]);
  });
});
