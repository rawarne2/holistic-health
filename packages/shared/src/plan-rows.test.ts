import { describe, expect, it } from "vitest";

import type { Exercise } from "./exercise";
import type { PlanSession } from "./plan";
import { TRAINING_PLAN_COLUMNS, toTrainingPlan } from "./plan-rows";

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
      [{ date: "2026-12-21", session_key: "push", moved_to: null }],
    );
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
    const plan = toTrainingPlan([row("2026-12-01"), row("2026-12-21")], []);
    expect(plan.versions.map((v) => v.effective_from)).toEqual(["2026-12-21", "2026-12-01"]);
  });

  it("throws on a row it does not understand", () => {
    expect(() =>
      toTrainingPlan([{ effective_from: "2026-12-21", training_plan_sessions: [sessionRow(1, 0, "x", { kind: "swim" })] }], []),
    ).toThrow();
  });

  it("names every column the parser reads", () => {
    for (const column of ["effective_from", "session_key", "distance_unit", "reps_max", "owner_id", "secondary_muscles"]) {
      expect(TRAINING_PLAN_COLUMNS).toContain(column);
    }
  });
});
