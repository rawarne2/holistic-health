import { describe, expect, it } from "vitest";

import type { Exercise, ExerciseKind } from "./exercise";
import { bestSets, recordText, type RecordWorkout } from "./records";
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
