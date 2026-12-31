import { describe, expect, it } from "vitest";

import { addDaysToKey, emptyWeek, openSessions, runForPlan, sessionsForDay, sessionSummary, type PlanSession, type TrainingPlan } from "./plan";
import { currentRacePlan, newRacePlanDays, NO_EXTRAS, racePlanOn, racePlanProblem, timeToGo, weeklyPlanBack, weeksOf, type RacePlan } from "./race-plan";

const session = (key: string, name: string, over: Partial<PlanSession> = {}): PlanSession => ({
  key,
  kind: "workout",
  name,
  distance: null,
  distance_unit: "mi",
  exercises: [],
  ...over,
});
const run = (key: string, distance: number | null, over: Partial<PlanSession> = {}) => session(key, "Easy run", { kind: "run", distance, ...over });
const push = session("p", "Push day");
/** Push day every day, so that any day the weekly plan answers for is easy to see. */
const weekly = { effective_from: "2026-12-01", days: emptyWeek().map(() => [push]) };

// 2027-01-04 is a Monday; the plan runs for two weeks, to Sunday the 17th.
const race = (over: Partial<RacePlan> = {}): RacePlan => ({
  id: "r1",
  name: "Test race",
  race_date: "2027-01-17",
  race_m: 5000,
  starts_on: "2027-01-04",
  ends_on: "2027-01-17",
  ended_on: null,
  days: {
    "2027-01-04": [run("a", 4)],
    "2027-01-06": [run("b", 5), session("s", "Legs")],
    "2027-01-10": [run("c", 10, { distance_unit: "km" })],
    "2027-01-17": [run("z", 3.11)],
  },
  ...over,
});
const plan = (over: Partial<TrainingPlan> = {}): TrainingPlan => ({ versions: [weekly], changes: [], races: [race()], ...over });
const keys = (of: TrainingPlan, day: string) => sessionsForDay(of, day).sessions.map(({ session: { key } }) => key);

describe("a day while a dated plan runs", () => {
  it("is the weekly plan's before the first day and after the last, and the dated plan's between", () => {
    expect(["2027-01-03", "2027-01-04", "2027-01-17", "2027-01-18"].map((day) => keys(plan(), day))).toEqual([["p"], ["a"], ["z"], ["p"]]);
  });

  it("is empty when the dated plan has nothing on it, and not the weekly plan's", () => {
    expect(keys(plan(), "2027-01-05")).toEqual([]);
  });

  it("goes back to the weekly plan from the day it was ended, and keeps what was planned before", () => {
    const ended = plan({ races: [race({ ended_on: "2027-01-10" })] });
    expect(["2027-01-06", "2027-01-09", "2027-01-10", "2027-01-17"].map((day) => keys(ended, day))).toEqual([["b", "s"], [], ["p"], ["p"]]);
    expect(keys(plan({ races: [race({ ended_on: "2027-01-04" })] }), "2027-01-04")).toEqual(["p"]);
  });

  it("shows a session moved over the start or the end once, on its new day", () => {
    const over = plan({
      changes: [
        { date: "2027-01-17", session_key: "z", moved_to: "2027-01-18" },
        { date: "2027-01-03", session_key: "p", moved_to: "2027-01-05" },
      ],
    });
    expect(["2027-01-03", "2027-01-05", "2027-01-17", "2027-01-18"].map((day) => keys(over, day))).toEqual([[], ["p"], [], ["p", "z"]]);
  });

  it("closes a dated run with a logged one", () => {
    const { sessions } = sessionsForDay(plan(), "2027-01-06");
    expect(openSessions(sessions, [runForPlan(8000)]).map(({ session: { key } }) => key)).toEqual(["s"]);
  });

  it("works for a plan read before there were dated plans", () => {
    expect(keys({ versions: [weekly], changes: [] }, "2027-01-06")).toEqual(["p"]);
  });
});

describe("which plan", () => {
  it("runs on a day, runs now or comes next, and when the weekly plan is back", () => {
    expect(racePlanOn(plan(), "2027-01-03")).toBeNull();
    expect(racePlanOn(plan(), "2027-01-17")?.id).toBe("r1");
    expect(currentRacePlan(plan(), "2026-12-31")?.id).toBe("r1");
    expect(currentRacePlan(plan(), "2027-01-17")?.id).toBe("r1");
    expect(currentRacePlan(plan(), "2027-01-18")).toBeNull();
    const old = race({ id: "old", starts_on: "2026-10-05", ends_on: "2026-11-01" });
    expect(currentRacePlan(plan({ races: [old, race()] }), "2026-12-31")?.id).toBe("r1");
    expect(currentRacePlan(plan({ races: [race({ ended_on: "2027-01-10" })] }), "2027-01-10")).toBeNull();
    expect(weeklyPlanBack(race())).toBe("2027-01-18");
    expect(weeklyPlanBack(race({ ended_on: "2027-01-10" }))).toBe("2027-01-10");
  });
});

describe("weeksOf", () => {
  it("has every day of the plan by week, with the planned distance in either unit", () => {
    const weeks = weeksOf(plan(), race());
    expect(weeks.map(({ start, days }) => [start, days.length])).toEqual([["2027-01-04", 7], ["2027-01-11", 7]]);
    // 9 mi and 10 km.
    expect(weeks[0]!.planned_m).toBe(24484.1);
    expect(weeks[1]!.planned_m).toBe(5005.06);
  });

  it("counts a moved run in its new week, and a skipped one nowhere", () => {
    const changes = [
      { date: "2027-01-10", session_key: "c", moved_to: "2027-01-11" },
      { date: "2027-01-06", session_key: "b", moved_to: null },
    ];
    expect(weeksOf(plan({ changes }), race()).map((week) => week.planned_m)).toEqual([6437.38, 15005.06]);
  });

  it("has only the plan's own days in a week it starts or ends in", () => {
    const short = race({ starts_on: "2027-01-07", ends_on: "2027-01-12" });
    expect(weeksOf(plan({ races: [short] }), short).map(({ start, days }) => [start, days.map(({ day }) => day.slice(8))])).toEqual([
      ["2027-01-04", ["07", "08", "09", "10"]],
      ["2027-01-11", ["11", "12"]],
    ]);
  });

  it("counts a run planned by time as no distance", () => {
    const timed = race({ days: { "2027-01-04": [run("t", null, { extras: { ...NO_EXTRAS, minutes: 40 } })] } });
    expect(weeksOf(plan({ races: [timed] }), timed)[0]!.planned_m).toBe(0);
  });
});

describe("newRacePlanDays", () => {
  const week = emptyWeek().map((day, i) => (i === 0 ? [run("mon", 4)] : i === 6 ? [session("sun", "Rest", { kind: "rest" })] : day));
  let n = 0;
  const newKey = () => `k${n++}`;
  const input = { starts_on: "2027-01-04", ends_on: "2027-01-17", race: { name: "City 10K", date: "2027-01-17", meters: 10_000, unit: "km" as const }, week, newKey };

  it("copies the week onto every date, each session with a key of its own, and ends with the race alone", () => {
    const days = newRacePlanDays(input);
    expect(Object.keys(days)).toEqual(["2027-01-04", "2027-01-10", "2027-01-11", "2027-01-17"]);
    expect(days["2027-01-04"]![0]).toMatchObject({ name: "Easy run", distance: 4 });
    const all = Object.values(days).flat();
    expect(new Set(all.map(({ key }) => key)).size).toBe(all.length);
    expect(all.some(({ key }) => key === "mon")).toBe(false);
    expect(days["2027-01-17"]).toEqual([
      { key: expect.any(String), kind: "run", name: "City 10K", distance: 10, distance_unit: "km", exercises: [], extras: { ...NO_EXTRAS, run_kind: "race" } },
    ]);
  });

  it("can start empty, with or without a race", () => {
    expect(Object.keys(newRacePlanDays({ ...input, week: null }))).toEqual(["2027-01-17"]);
    expect(newRacePlanDays({ ...input, week: null, race: null })).toEqual({});
  });
});

describe("timeToGo", () => {
  it("counts whole weeks, then days", () => {
    const race = "2027-05-02";
    expect(["2026-12-31", "2027-04-18", "2027-04-19", "2027-05-01", "2027-05-02"].map((day) => timeToGo(day, race))).toEqual([
      "17 weeks to go",
      "2 weeks to go",
      "13 days to go",
      "Tomorrow",
      "Today",
    ]);
  });
});

describe("racePlanProblem", () => {
  const today = "2026-12-31";
  const good = { name: "Flying Pig", starts_on: today, ends_on: "2027-05-02", race_date: "2027-05-02" };

  it("is null for a good plan, from a week to 30 weeks", () => {
    expect(racePlanProblem(good, today)).toBeNull();
    expect(racePlanProblem({ ...good, race_date: null }, today)).toBeNull();
    for (const days of [7, 210]) expect(racePlanProblem({ ...good, ends_on: addDaysToKey(today, days - 1), race_date: null }, today)).toBeNull();
  });

  it("says what is wrong", () => {
    expect(racePlanProblem({ ...good, name: " " }, today)).toBe("Give the plan a name.");
    expect(racePlanProblem({ ...good, starts_on: "2026-12-30" }, today)).toBe("A plan starts today or later.");
    expect(racePlanProblem({ ...good, ends_on: addDaysToKey(today, 5), race_date: null }, today)).toBe("A plan needs at least one week.");
    expect(racePlanProblem({ ...good, ends_on: addDaysToKey(today, 210), race_date: null }, today)).toBe("A plan can be up to 30 weeks long. Start it later, or end it sooner.");
    expect(racePlanProblem({ ...good, race_date: "2027-05-03" }, today)).toBe("The race has to be on a day of the plan.");
  });
});

describe("sessionSummary", () => {
  it("has the minutes of a run planned by time, and the distance when there are both", () => {
    const extras = { ...NO_EXTRAS, minutes: 40 };
    expect(sessionSummary(run("t", null, { extras }))).toBe("Easy run · 40 min");
    expect(sessionSummary(run("t", 5, { extras }))).toBe("Easy run · 5 mi");
  });
});
