import { describe, expect, it } from "vitest";

import type { PlanSession, TrainingPlan } from "./plan";
import { addDaysToKey } from "./plan";
import type { TargetAnswers, TargetNumbers } from "./targets";
import { newestWeek, suggestionFor, weekReview, type ReviewDay } from "./weekly-review";

const session = (key: string, name: string, kind: PlanSession["kind"] = "workout"): PlanSession => ({ key, kind, name, distance: null, distance_unit: "mi", exercises: [] });
/** Monday first: pull, run, push, rest, legs, yoga, rest. */
const plan: TrainingPlan = {
  versions: [{ effective_from: "2026-12-01", days: [[session("pull", "Pull day")], [session("run", "Easy run", "run")], [session("push", "Push day")], [session("r1", "Rest", "rest")], [session("legs", "Leg day")], [session("yoga", "Yoga", "activity")], [session("r2", "Rest", "rest")]] }],
  changes: [],
};
const START = "2026-12-21";
const TARGET: TargetNumbers = { kcal: 2000, protein_g: 160, carbs_g: 190, fat_g: 65 };

/** Seven days from Monday; null is a day with no food logged. */
const week = (food: ([number, number] | null)[], over: Partial<Record<number, Partial<ReviewDay>>> = {}): ReviewDay[] =>
  food.map((eaten, i) => ({ day: addDaysToKey(START, i), eaten: eaten && { kcal: eaten[0], protein_g: eaten[1] }, target: TARGET, workouts: [], runs: [], ...over[i] }));
const same = (kcal: number, protein: number, days = 7) => week(Array.from({ length: 7 }, (_, i) => (i < days ? [kcal, protein] : null)));

describe("newestWeek", () => {
  it.each([
    ["2026-12-30", 9, "2026-12-21"],
    ["2026-12-28", 0, "2026-12-21"],
    // Sunday: the week counts as finished from 5 pm.
    ["2026-12-27", 16, "2026-12-14"],
    ["2026-12-27", 17, "2026-12-21"],
    ["2027-01-01", 12, "2026-12-21"],
  ])("on %s at %i:00 is the week of %s", (today, hour, start) => {
    expect(newestWeek(today, hour)).toBe(start);
  });
});

describe("weekReview", () => {
  it("averages only the days with food logged, beside their targets", () => {
    const review = weekReview(week([[2000, 100], null, [2200, 140], null, null, [1800, 120], null]), plan);
    expect(review).toMatchObject({ start: START, end: "2026-12-27", daysLogged: 3, average: { kcal: 2000, protein_g: 120 }, target: { kcal: 2000, protein_g: 160 } });
  });

  it("uses each day's own targets when they changed in the week", () => {
    const days = week([[2000, 100], [2000, 100], null, null, null, null, null], { 1: { target: { ...TARGET, kcal: 2400, protein_g: 140 } } });
    expect(weekReview(days, plan).target).toEqual({ kcal: 2200, protein_g: 150 });
  });

  it("gives no average for a week without food, and no target without targets", () => {
    expect(weekReview(week([null, null, null, null, null, null, null]), plan)).toMatchObject({ daysLogged: 0, average: null, target: null });
    expect(weekReview(week([[2000, 100], null, null, null, null, null, null], { 0: { target: null } }), plan).target).toBeNull();
  });

  it("counts planned sessions, rest left out, and those done", () => {
    const lift = { name: "Pull day", minutes: 50, cardioOnly: false };
    const days = week([null, null, null, null, null, null, null], { 0: { workouts: [lift] }, 3: { workouts: [{ name: "Extra", minutes: 20, cardioOnly: false }] } });
    expect(weekReview(days, plan)).toMatchObject({ planned: 5, done: 1, workouts: 2, minutes: 70 });
  });

  it("counts a moved session on its new day and a skipped one not at all", () => {
    const moved: TrainingPlan = { ...plan, changes: [{ date: "2026-12-21", session_key: "pull", moved_to: "2026-12-24" }, { date: "2026-12-25", session_key: "legs", moved_to: null }] };
    const days = week([null, null, null, null, null, null, null], { 3: { workouts: [{ name: "Pull day", minutes: 50, cardioOnly: false }] } });
    expect(weekReview(days, moved)).toMatchObject({ planned: 4, done: 1 });
  });
});

describe("weekReview with runs", () => {
  const nothing = [null, null, null, null, null, null, null];
  const lift = { name: "Pull day", minutes: 50, cardioOnly: false };

  it("counts them and their distance apart from workouts, and as done when one closes a planned run", () => {
    const both: TrainingPlan = { ...plan, versions: [{ effective_from: "2026-12-01", days: [[session("pull", "Pull day")], [session("run", "Easy run", "run")], [], [], [], [], []] }] };
    const days = week(nothing, { 0: { workouts: [lift] }, 1: { runs: [{ meters: 4828.032, seconds: 1600 }] }, 4: { runs: [{ meters: 8046.72, seconds: 2600 }] } });
    expect(weekReview(days, both)).toMatchObject({ planned: 2, done: 2, workouts: 1, minutes: 50, runs: 2, run_m: 12874.75 });
  });

  it("does not take a run for a lift", () => {
    expect(weekReview(week(nothing, { 0: { runs: [{ meters: 5000, seconds: 1600 }] } }), plan)).toMatchObject({ done: 0, runs: 1 });
  });

  it("is zero without any", () => expect(weekReview(week(nothing), plan)).toMatchObject({ runs: 0, run_m: 0 }));
});

describe("suggestionFor", () => {
  const answers: TargetAnswers = { sex: "male", birthDate: "1996-01-01", heightCm: 178, weightKg: 80, activity: "moderate", goal: "maintain", weeklyLb: 0 };
  const suggest = (days: ReviewDay[], over: Partial<Parameters<typeof suggestionFor>[0]> = {}) =>
    suggestionFor({ days, today: "2026-12-30", targets: { ...TARGET, effective_from: "2026-12-14" }, answers, quiet: false, ...over });

  it("suggests a nearer protein target, halfway, with the calories kept", () => {
    expect(suggest(same(2000, 100))).toEqual({ kind: "protein", before: TARGET, after: { kcal: 2000, protein_g: 130, carbs_g: 220, fat_g: 65 } });
  });

  it("does not when protein is close to the target", () => {
    expect(suggest(same(2000, 136))).toBeNull();
    expect(suggest(same(2000, 135))).not.toBeNull();
  });

  it("never goes below 1.2 g of protein per kg", () => {
    // Halfway would be 90 g; 1.2 x 80 kg is 96, so 100 g.
    expect(suggest(same(2000, 20))!.after.protein_g).toBe(100);
    expect(suggest(same(2000, 40), { targets: { ...TARGET, protein_g: 100, effective_from: "2026-12-14" } })).toBeNull();
  });

  const losing = { answers: { ...answers, goal: "lose" as const, weeklyLb: 1 } };
  it("suggests a gentler pace when losing and well over, by at most 10%", () => {
    expect(suggest(same(2300, 160), losing)).toEqual({ kind: "pace", before: TARGET, after: { kcal: 2200, protein_g: 160, carbs_g: 240, fat_g: 65 } });
    expect(suggest(same(2200, 160), losing)).toBeNull();
    expect(suggest(same(2300, 160))).toBeNull();
  });

  it("never raises a losing target past maintenance", () => {
    // Maintenance is 2,740 kcal for these answers, so 10% more than 2,640 would be too much.
    const targets = { ...TARGET, kcal: 2640, effective_from: "2026-12-14" };
    expect(suggest(same(3200, 160), { ...losing, targets })!.after.kcal).toBe(2740);
    // Nothing worth asking about is left between the target and maintenance.
    expect(suggest(same(3200, 160), { ...losing, targets: { ...targets, kcal: 2700 } })).toBeNull();
  });

  it("never goes past 10%, by even part of a calorie: the database refuses that", () => {
    for (let kcal = 1500; kcal <= 2400; kcal++) {
      const targets = { ...TARGET, kcal, effective_from: "2026-12-14" };
      const after = suggest(same(3200, 160), { ...losing, targets })!.after.kcal;
      // In whole numbers, as the database's exact decimals are.
      expect(after * 100, `from ${kcal}`).toBeLessThanOrEqual(kcal * 110);
    }
  });

  it("does not count a day that is not over", () => {
    // Six days at 88% of the protein target, and a Sunday with only breakfast logged at 5 pm.
    const days = week([[2000, 141], [2000, 141], [2000, 141], [2000, 141], [2000, 141], [2000, 141], [400, 20]]);
    expect(suggest(days, { today: "2026-12-27" })).toBeNull();
    // Five logged days, but only four are over.
    expect(suggest(week([[2000, 100], [2000, 100], [2000, 100], [2000, 100], null, null, [400, 20]]), { today: "2026-12-27" })).toBeNull();
    // The finished days alone can still suggest something that evening.
    expect(suggest(same(2000, 100), { today: "2026-12-27" })).toMatchObject({ kind: "protein" });
  });

  it("puts the pace first: one suggestion a week", () => {
    expect(suggest(same(2300, 60), losing)!.kind).toBe("pace");
  });

  it("never suggests fewer calories, whatever was eaten", () => {
    for (const kcal of [600, 1200, 1700, 2000, 2600, 4000]) {
      for (const goal of ["lose", "maintain", "gain"] as const) {
        const found = suggest(same(kcal, 160), { answers: { ...answers, goal, weeklyLb: goal === "maintain" ? 0 : 0.5 } });
        expect(found?.after.kcal ?? 2000).toBeGreaterThanOrEqual(2000);
      }
    }
  });

  it("suggests nothing from fewer than 5 logged days, in quiet hours, or for new targets", () => {
    expect(suggest(same(2000, 100, 4))).toBeNull();
    expect(suggest(same(2000, 100, 5))).not.toBeNull();
    expect(suggest(same(2000, 100), { quiet: true })).toBeNull();
    expect(suggest(same(2000, 100), { targets: { ...TARGET, effective_from: "2026-12-23" } })).toBeNull();
    expect(suggest(same(2000, 100), { targets: null })).toBeNull();
  });
});
