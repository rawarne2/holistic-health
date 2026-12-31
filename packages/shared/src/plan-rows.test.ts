import { describe, expect, it } from "vitest";

import type { Exercise } from "./exercise";
import type { PlanSession } from "./plan";
import { RACE_PLAN_COLUMNS, TRAINING_PLAN_COLUMNS, toTrainingPlan } from "./plan-rows";
import { NO_EXTRAS } from "./race-plan";

const exerciseRow = (id: string, owner_id: string | null = null) => ({
  id,
  owner_id,
  name: id,
  kind: "weight_reps",
  equipment: null,
  body_part: null,
  main_muscle: null,
  secondary_muscles: [],
});
const exercise = (id: string, is_mine = false): Exercise => ({
  id,
  name: id,
  kind: "weight_reps",
  equipment: null,
  body_part: null,
  main_muscle: null,
  secondary_muscles: [],
  is_mine,
});
const sessionRow = (weekday: number, position: number, session_key: string, extra = {}) => ({
  weekday,
  position,
  session_key,
  kind: "workout",
  name: session_key,
  distance: null,
  distance_unit: "mi",
  training_plan_exercises: [],
  ...extra,
});

describe("toTrainingPlan", () => {
  it("puts sessions on their weekday and everything in order, whatever order the rows come in", () => {
    const plan = toTrainingPlan(
      [
        {
          effective_from: "2026-12-21",
          training_plan_sessions: [
            sessionRow(7, 0, "long", { kind: "run", distance: 6.2, distance_unit: "km" }),
            sessionRow(1, 1, "core"),
            sessionRow(1, 0, "push", {
              training_plan_exercises: [
                { position: 1, sets: 2, reps_min: null, reps_max: null, exercises: exerciseRow("mine", "me") },
                { position: 0, sets: 3, reps_min: 8, reps_max: 12, exercises: exerciseRow("bench") },
              ],
            }),
          ],
        },
      ],
      [{ date: "2026-12-21", session_key: "push", moved_to: null }], []);
    const days = plan.versions[0]!.days;
    expect(days).toHaveLength(7);
    expect(days[0]!.map((s) => s.key)).toEqual(["push", "core"]);
    expect(days[0]![0]!.exercises).toEqual([
      { exercise: exercise("bench"), sets: 3, reps_min: 8, reps_max: 12 },
      { exercise: exercise("mine", true), sets: 2, reps_min: null, reps_max: null },
    ]);
    const long: PlanSession = { key: "long", kind: "run", name: "long", distance: 6.2, distance_unit: "km", exercises: [] };
    expect(days[6]).toEqual([long]);
    expect(days[2]).toEqual([]);
    expect(plan.changes).toEqual([{ date: "2026-12-21", session_key: "push", moved_to: null }]);
  });

  it("puts the newest version first", () => {
    const row = (effective_from: string) => ({ effective_from, training_plan_sessions: [] });
    const plan = toTrainingPlan([row("2026-12-01"), row("2026-12-21")], [], []);
    expect(plan.versions.map((v) => v.effective_from)).toEqual(["2026-12-21", "2026-12-01"]);
  });

  it("throws on a row it does not understand", () => {
    expect(() =>
      toTrainingPlan([{ effective_from: "2026-12-21", training_plan_sessions: [sessionRow(1, 0, "x", { kind: "swim" })] }], [], []),
    ).toThrow();
  });

  it("names every column the parser reads", () => {
    for (const column of ["effective_from", "session_key", "distance_unit", "reps_max", "owner_id", "secondary_muscles"]) {
      expect(TRAINING_PLAN_COLUMNS).toContain(column);
    }
  });
});

describe("dated plans", () => {
  const raceSession = (date: string, position: number, session_key: string, over = {}) => ({
    date, position, session_key, kind: "run", name: session_key, distance: 5, distance_unit: "mi", ...NO_EXTRAS, race_plan_exercises: [], ...over,
  });
  const raceRow = (over = {}) => ({
    id: "r", name: "City 10K", race_date: "2027-01-17", race_m: 10000, starts_on: "2027-01-04", ends_on: "2027-01-17", ended_on: null, race_plan_sessions: [], ...over,
  });

  it("have each date's sessions in order, with what only they hold", () => {
    const plan = toTrainingPlan([], [], [
      raceRow({
        race_plan_sessions: [
          raceSession("2027-01-06", 1, "legs", {
            kind: "workout", distance: null, lighter: true,
            race_plan_exercises: [
              { position: 1, sets: 2, reps_min: null, reps_max: null, exercises: exerciseRow("b") },
              { position: 0, sets: 3, reps_min: 5, reps_max: 8, exercises: exerciseRow("a", "me") },
            ],
          }),
          raceSession("2027-01-06", 0, "easy", { effort_low: 2, effort_high: 4 }),
          raceSession("2027-01-04", 0, "first"),
        ],
      }),
    ]);
    const [race] = plan.races!;
    expect(race).toMatchObject({ id: "r", name: "City 10K", race_m: 10000, ended_on: null });
    expect(Object.keys(race!.days).sort()).toEqual(["2027-01-04", "2027-01-06"]);
    expect(race!.days["2027-01-06"]!.map(({ key }) => key)).toEqual(["easy", "legs"]);
    expect(race!.days["2027-01-06"]![0]!.extras).toEqual({ ...NO_EXTRAS, effort_low: 2, effort_high: 4 });
    expect(race!.days["2027-01-06"]![1]!.exercises.map(({ exercise: one, sets }) => [one.id, one.is_mine, sets])).toEqual([["a", true, 3], ["b", false, 2]]);
  });

  it("asks the database for every column it reads", () => {
    for (const column of [...Object.keys(raceSession("", 0, "")), ...Object.keys(raceRow())]) expect(RACE_PLAN_COLUMNS).toContain(column);
  });

  it("are none when there are none", () => expect(toTrainingPlan([], [], []).races).toEqual([]));
});
