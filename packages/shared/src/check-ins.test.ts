import { describe, expect, it } from "vitest";

import { checkInFor, LATE_ENTRY_HOUR, nextSession, type CheckInInput, type CheckInRow, type LoggedDay } from "./check-ins";
import { addDaysToKey, type PlanSession, type TrainingPlan } from "./plan";

const session = (key: string, name: string, kind: PlanSession["kind"] = "workout"): PlanSession => ({ key, kind, name, distance: null, distance_unit: "mi", exercises: [] });
/** Monday first: pull, run, push, rest, legs, yoga, rest. */
const plan: TrainingPlan = {
  versions: [
    {
      effective_from: "2026-12-01",
      days: [[session("pull", "Pull day")], [session("run", "Easy run", "run")], [session("push", "Push day")], [session("r1", "Rest", "rest")], [session("legs", "Leg day")], [session("yoga", "Yoga", "activity")], [session("r2", "Rest", "rest")]],
    },
  ],
  changes: [],
};

/** A Wednesday; the day before had a run planned. */
const TODAY = "2026-12-30";
const YESTERDAY = "2026-12-29";
const RUN = { name: "Easy run", cardioOnly: true };

const full = (day: string): LoggedDay => ({ day, mealHours: [8, 12, 19], workouts: [] });
/** Eight days of food, with `over` replacing days by date. */
const log = (...over: LoggedDay[]): LoggedDay[] =>
  Array.from({ length: 9 }, (_, i) => addDaysToKey(TODAY, i - 8)).map((day) => over.find((d) => d.day === day) ?? (day === TODAY ? { day, mealHours: [], workouts: [] } : full(day)));
const row = (over: Partial<CheckInRow> = {}): CheckInRow => ({ asked_on: TODAY, day: YESTERDAY, asks_food: true, asks_training: true, food_answer: null, training_answer: null, dismissed_at: null, ...over });

const ask = (over: Partial<CheckInInput> = {}) => checkInFor({ today: TODAY, hour: 9, days: log(), plan, rows: [], quiet: false, ...over });
const names = (result: ReturnType<typeof ask>) => result && { day: result.day, food: result.food, training: result.sessions.map((s) => s.session.name), isNew: result.isNew };

describe("checkInFor, when it asks", () => {
  it("asks in the morning about the training that is open, and only that", () => {
    expect(names(ask())).toEqual({ day: YESTERDAY, food: false, training: ["Easy run"], isNew: true });
  });

  it("asks about food when nothing is logged from 2 pm on", () => {
    const days = log({ day: YESTERDAY, mealHours: [8, 12], workouts: [RUN] });
    expect(names(ask({ days }))).toEqual({ day: YESTERDAY, food: true, training: [], isNew: true });
    expect(ask({ days: log({ day: YESTERDAY, mealHours: [8, 14], workouts: [RUN] }) })).toBeNull();
  });

  it("asks about both at once", () => {
    expect(names(ask({ days: log({ day: YESTERDAY, mealHours: [8], workouts: [] }) }))).toEqual({ day: YESTERDAY, food: true, training: ["Easy run"], isNew: true });
  });

  it("asks from 8 pm about today's food, never its training", () => {
    expect(names(ask({ hour: 20 }))).toEqual({ day: TODAY, food: true, training: [], isNew: true });
    expect(ask({ hour: 20, days: log({ day: TODAY, mealHours: [18], workouts: [] }) })).toBeNull();
  });

  it.each([0, 5, 7, 21, 23])("is quiet at %i:00", (hour) => {
    expect(ask({ hour })).toBeNull();
  });

  it("asks about food only when they log food most days", () => {
    const sparse = log().map((d) => (d.day === "2026-12-24" || d.day === "2026-12-26" ? d : { ...d, mealHours: [] }));
    expect(names(ask({ days: sparse }))).toMatchObject({ food: false });
    const three = log().map((d) => (["2026-12-24", "2026-12-26", "2026-12-27"].includes(d.day) ? d : { ...d, mealHours: [] }));
    expect(names(ask({ days: three }))).toMatchObject({ food: true });
  });

  it("asks nothing about food in the quiet hours after an eating concern", () => {
    const days = log({ day: YESTERDAY, mealHours: [], workouts: [] });
    expect(names(ask({ days, quiet: true }))).toMatchObject({ food: false, training: ["Easy run"] });
    expect(ask({ days, quiet: true, rows: [row({ training_answer: "not_this_time" })] })).toBeNull();
    expect(ask({ hour: 20, quiet: true })).toBeNull();
  });

  it("works without a plan", () => {
    expect(ask({ plan: { versions: [], changes: [] } })).toBeNull();
  });
});

describe("checkInFor, the roadmap's six cases", () => {
  it("a meal logged late closes the food part, and leaves training open", () => {
    const rows = [row()];
    expect(names(ask({ rows, days: log({ day: YESTERDAY, mealHours: [8, 12], workouts: [] }) }))).toEqual({ day: YESTERDAY, food: true, training: ["Easy run"], isNew: false });
    expect(names(ask({ rows, days: log({ day: YESTERDAY, mealHours: [8, 12, 21], workouts: [] }) }))).toEqual({ day: YESTERDAY, food: false, training: ["Easy run"], isNew: false });
  });

  it("food logged at the time the question offers closes the food part", () => {
    const rows = [row({ asks_training: false })];
    expect(ask({ rows, days: log({ day: YESTERDAY, mealHours: [8, LATE_ENTRY_HOUR], workouts: [] }) })).toBeNull();
  });

  it("a confirmed missed meal is an answer about food only", () => {
    const days = log({ day: YESTERDAY, mealHours: [8], workouts: [] });
    expect(names(ask({ days, rows: [row({ food_answer: "nothing_to_add" })] }))).toEqual({ day: YESTERDAY, food: false, training: ["Easy run"], isNew: false });
  });

  it("a day without food is asked about once, and marked as one", () => {
    const days = log({ day: YESTERDAY, mealHours: [], workouts: [RUN] });
    expect(ask({ days })).toMatchObject({ food: true, noFoodAtAll: true });
    expect(ask({ days, rows: [row({ asks_training: false, food_answer: "nothing_to_add" })] })).toBeNull();
  });

  it("a skipped workout is an answer, and one taken off the week is never asked about", () => {
    expect(ask({ rows: [row({ asks_food: false, training_answer: "not_this_time" })] })).toBeNull();
    expect(ask({ plan: { ...plan, changes: [{ date: YESTERDAY, session_key: "run", moved_to: null }] } })).toBeNull();
    expect(ask({ plan: { ...plan, changes: [{ date: YESTERDAY, session_key: "run", moved_to: "2026-12-31" }] } })).toBeNull();
  });

  it("a planned rest day is never asked about", () => {
    // Monday 2026-12-28: the day before was a rest day.
    const days = log().map((d) => ({ ...d, day: addDaysToKey(d.day, -2) }));
    expect(ask({ today: "2026-12-28", days })).toBeNull();
  });

  it("a dismissed prompt does not come back, that day or the next morning", () => {
    const days = log({ day: YESTERDAY, mealHours: [], workouts: [] });
    expect(ask({ days, rows: [row({ dismissed_at: "2026-12-30T14:00:00Z" })] })).toBeNull();
    expect(ask({ hour: 20, days, rows: [row({ dismissed_at: "2026-12-30T14:00:00Z" })] })).toBeNull();
  });
});

describe("checkInFor, at most once", () => {
  it("asks once a day: no evening question after a morning one", () => {
    expect(ask({ hour: 20, rows: [row({ food_answer: "nothing_to_add", training_answer: "still_planned" })] })).toBeNull();
  });

  it("does not ask again the next morning about food asked about that evening", () => {
    const evening = row({ asked_on: YESTERDAY, day: YESTERDAY, asks_training: false });
    const days = log({ day: YESTERDAY, mealHours: [], workouts: [] });
    expect(names(ask({ days, rows: [evening] }))).toEqual({ day: YESTERDAY, food: false, training: ["Easy run"], isNew: true });
  });

  it("keeps an unanswered question until the evening quiet starts", () => {
    expect(ask({ hour: 20, rows: [row()] })).toMatchObject({ isNew: false, day: YESTERDAY });
    expect(ask({ hour: 21, rows: [row()] })).toBeNull();
  });
});

describe("nextSession", () => {
  it("is the next one that is not rest, today included", () => {
    expect(nextSession(plan, TODAY, [])).toMatchObject({ day: TODAY, session: { name: "Push day" } });
    expect(nextSession(plan, TODAY, [{ name: "Push day", cardioOnly: false }])).toMatchObject({ day: "2027-01-01", session: { name: "Leg day" } });
    expect(nextSession({ versions: [], changes: [] }, TODAY, [])).toBeNull();
  });
});
