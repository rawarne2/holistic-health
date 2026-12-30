import { describe, expect, it } from "vitest";

import { countMuscles, MUSCLE_GROUPS, type CountedSet, type MuscleGroupId } from "./muscles";
import { setsIn, trainedGroups, trainingChart, trainingWeeks, type TrainingDay } from "./training-weeks";

/** A Wednesday: its week is December 28 to January 3. */
const TODAY = "2026-12-30";
const bench: CountedSet = { is_warmup: false, main_muscle: "mid_chest", secondary_muscles: ["triceps", "front_delts"] };
const row: CountedSet = { is_warmup: false, main_muscle: "latissimus_dorsi", secondary_muscles: ["biceps"] };
const run: CountedSet = { is_warmup: false, main_muscle: null, secondary_muscles: [] };
const warmUp = (set: CountedSet): CountedSet => ({ ...set, is_warmup: true });
const on = (day: string, ...sets: CountedSet[]): TrainingDay => ({ day, sets });

describe("trainingWeeks", () => {
  it("puts a Sunday and the Monday after it in different weeks", () => {
    const weeks = trainingWeeks([on("2026-12-20", bench), on("2026-12-21", bench, bench), on("2026-12-27", bench)], TODAY);
    expect(weeks.map((week) => [week.start, week.end, week.workouts, setsIn(week, "all")])).toEqual([
      ["2026-12-14", "2026-12-20", 1, 1],
      ["2026-12-21", "2026-12-27", 2, 3],
      ["2026-12-28", "2027-01-03", 0, 0],
    ]);
  });

  it("marks only the week of today as not over, up to and including its Sunday", () => {
    const soFar = (today: string) => trainingWeeks([on("2026-12-21", bench)], today).filter((week) => week.soFar).map((week) => week.start);
    expect(soFar("2026-12-21")).toEqual(["2026-12-21"]);
    expect(soFar("2026-12-27")).toEqual(["2026-12-21"]);
    expect(soFar("2026-12-28")).toEqual(["2026-12-28"]);
  });

  it("covers eight weeks with this one, and leaves out what is older", () => {
    const weeks = trainingWeeks([on("2026-11-08", bench), on("2026-11-09", bench)], TODAY);
    expect(weeks).toHaveLength(8);
    expect(weeks[0]).toMatchObject({ start: "2026-11-09", workouts: 1 });
  });

  it("starts at the first week with a workout, and keeps the weeks without one after it", () => {
    const weeks = trainingWeeks([on("2026-12-09", bench), on("2026-12-22", bench)], TODAY);
    expect(weeks.map((week) => [week.start, week.workouts])).toEqual([["2026-12-07", 1], ["2026-12-14", 0], ["2026-12-21", 1], ["2026-12-28", 0]]);
    expect(trainingWeeks([], TODAY)).toEqual([]);
  });

  it("keeps whole weeks across both clock changes", () => {
    // The clocks go back on November 1 and forward on March 14.
    expect(trainingWeeks([on("2026-10-26", bench), on("2026-11-01", bench), on("2026-11-02", bench)], "2026-11-04").map((week) => [week.start, week.workouts])).toEqual([
      ["2026-10-26", 2],
      ["2026-11-02", 1],
    ]);
    expect(trainingWeeks([on("2027-03-14", bench), on("2027-03-15", bench)], "2027-03-17").map((week) => [week.start, week.workouts])).toEqual([
      ["2027-03-08", 1],
      ["2027-03-15", 1],
    ]);
  });
});

describe("setsIn", () => {
  const [week] = trainingWeeks([on("2026-12-28", warmUp(bench), bench, bench, row), on("2026-12-29", run)], TODAY);

  it("counts each working set once in all of them, also one without a muscle", () => {
    expect(setsIn(week!, "all")).toBe(4);
  });

  it("counts a group exactly as the Train tab does", () => {
    const counts = countMuscles([warmUp(bench), bench, bench, row, run]);
    for (const group of Object.keys(MUSCLE_GROUPS) as MuscleGroupId[]) expect(setsIn(week!, group)).toBe(counts.groups[group]);
    expect([setsIn(week!, "chest"), setsIn(week!, "triceps"), setsIn(week!, "biceps"), setsIn(week!, "quads")]).toEqual([2, 1, 0.5, 0]);
  });
});

describe("trainedGroups", () => {
  it("has the groups trained in these weeks, most sets first, and none from warm-ups alone", () => {
    const squat: CountedSet = { is_warmup: true, main_muscle: "quads", secondary_muscles: [] };
    const weeks = trainingWeeks([on("2026-12-15", row, row), on("2026-12-22", bench, squat)], TODAY);
    expect(trainedGroups(weeks)).toEqual(["lats", "chest", "biceps", "shoulders", "triceps"]);
  });
});

describe("trainingChart", () => {
  const many = (count: number) => Array.from({ length: count }, () => bench);

  it("draws columns from zero, and a week without a workout as unknown, not zero", () => {
    const weeks = trainingWeeks([on("2026-12-08", ...many(12)), on("2026-12-22", ...many(20)), on("2026-12-29", ...many(5))], TODAY);
    expect(trainingChart(weeks, "all")).toEqual({ ticks: [0, 5, 10, 15, 20], columns: [12 / 20, null, 1, 5 / 20] });
  });

  it("has zero for a group left out of a week with a workout", () => {
    const weeks = trainingWeeks([on("2026-12-15", row), on("2026-12-22", bench, bench)], TODAY);
    expect(trainingChart(weeks, "chest")).toEqual({ ticks: [0, 1, 2, 3, 4], columns: [0, 0.5, null] });
  });

  it("is null until two weeks have a workout", () => {
    expect(trainingChart(trainingWeeks([on("2026-12-22", bench), on("2026-12-24", bench)], TODAY), "all")).toBeNull();
    expect(trainingChart([], "all")).toBeNull();
    expect(trainingChart(trainingWeeks([on("2026-12-22", bench), on("2026-12-29", bench)], TODAY), "all")).not.toBeNull();
  });

  it("still draws when only warm-ups were logged", () => {
    const weeks = trainingWeeks([on("2026-12-15", warmUp(bench)), on("2026-12-22", warmUp(bench))], TODAY);
    expect(trainingChart(weeks, "all")!.columns).toEqual([0, 0, null]);
  });
});
