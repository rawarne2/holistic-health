import { describe, expect, it } from "vitest";

import type { Exercise, ExerciseKind } from "./exercise";
import {
  addDaysToKey,
  closedBy,
  currentWeek,
  emptyWeek,
  moveDays,
  openSessions,
  planFromWorkout,
  sessionsForDay,
  sessionSummary,
  versionsAfterSave,
  weekdayOf,
  weekWithDay,
  type DaySession,
  type LoggedForPlan,
  type PlanExercise,
  type PlanSession,
  type PlanVersion,
  type TrainingPlan,
} from "./plan";
import type { SetValues } from "./workout";

const exercise = (kind: ExerciseKind = "weight_reps", id = "ex-1"): Exercise => ({
  id,
  name: "Bench press",
  kind,
  equipment: null,
  body_part: null,
  main_muscle: "chest",
  secondary_muscles: [],
  is_mine: false,
});

const planned = (): PlanExercise => ({ exercise: exercise(), sets: 3, reps_min: 8, reps_max: 12 });

const session = (key: string, name: string, over: Partial<PlanSession> = {}): PlanSession => ({
  key,
  kind: "workout",
  name,
  distance: null,
  distance_unit: "mi",
  exercises: [],
  ...over,
});

const push = session("p", "Push day");
const pull = session("l", "Pull day");
const rest = session("r", "Rest", { kind: "rest" });
const easyRun = session("e", "Easy run", { kind: "run", distance: 5 });
const yoga = session("y", "Yoga", { kind: "activity" });

/** Monday to Sunday; days not given are empty. */
const week = (days: Partial<Record<number, PlanSession[]>>): PlanSession[][] => emptyWeek().map((empty, i) => days[i + 1] ?? empty);

// 2026-12-21 is a Monday.
const first: PlanVersion = { effective_from: "2026-12-14", days: week({ 1: [push], 3: [pull], 4: [rest] }) };
const second: PlanVersion = {
  effective_from: "2026-12-24",
  days: week({ 1: [push], 3: [session("l", "Back day")], 4: [rest] }),
};

const plan = (over: Partial<TrainingPlan> = {}): TrainingPlan => ({ versions: [second, first], changes: [], ...over });

const own = (s: PlanSession, day: string): DaySession => ({ session: s, plannedFor: day });

describe("day keys", () => {
  it("weekdayOf is 1 for Monday and 7 for Sunday", () => {
    expect(weekdayOf("2026-12-21")).toBe(1);
    expect(weekdayOf("2026-12-23")).toBe(3);
    expect(weekdayOf("2026-12-27")).toBe(7);
  });

  it("addDaysToKey crosses a month end, a year end and a US clock change", () => {
    expect(addDaysToKey("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDaysToKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToKey("2027-03-13", 1)).toBe("2027-03-14");
    expect(addDaysToKey("2027-03-14", 1)).toBe("2027-03-15");
    expect(addDaysToKey("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("emptyWeek is seven separate empty days", () => {
    const days = emptyWeek();
    expect(days).toEqual([[], [], [], [], [], [], []]);
    expect(days[0]).not.toBe(days[1]);
  });
});

describe("sessionsForDay", () => {
  it("is empty before the first version and with no plan", () => {
    expect(sessionsForDay(plan(), "2026-12-09")).toEqual({ sessions: [], away: [] });
    expect(sessionsForDay({ versions: [], changes: [] }, "2026-12-23")).toEqual({ sessions: [], away: [] });
  });

  it("shows the weekday's sessions, planned for that day, from the version that applies", () => {
    expect(sessionsForDay(plan(), "2026-12-23")).toEqual({ sessions: [own(pull, "2026-12-23")], away: [] });
    expect(sessionsForDay(plan(), "2026-12-30").sessions[0]!.session.name).toBe("Back day");
  });

  describe("a session moved from Wednesday the 23rd to Thursday the 24th", () => {
    const moved = plan({ changes: [{ date: "2026-12-23", session_key: "l", moved_to: "2026-12-24" }] });

    it("is away from the 23rd", () => {
      expect(sessionsForDay(moved, "2026-12-23")).toEqual({ sessions: [], away: [{ session: pull, movedTo: "2026-12-24" }] });
    });

    it("takes the place of Rest on the 24th, as the version of its own day had it", () => {
      expect(sessionsForDay(moved, "2026-12-24")).toEqual({ sessions: [own(pull, "2026-12-23")], away: [] });
    });

    it("is back the next Wednesday", () => {
      expect(sessionsForDay(moved, "2026-12-30").sessions.map((s) => s.session.key)).toEqual(["l"]);
      expect(sessionsForDay(moved, "2026-12-31").sessions.map((s) => s.session.key)).toEqual(["r"]);
    });
  });

  it("puts the day's own sessions first, then the arrivals by the day they were planned for", () => {
    const changes = [
      { date: "2026-12-23", session_key: "l", moved_to: "2026-12-25" },
      { date: "2026-12-21", session_key: "p", moved_to: "2026-12-25" },
    ];
    const versions = [{ effective_from: "2026-12-14", days: week({ 1: [push], 3: [pull], 5: [easyRun] }) }];
    expect(sessionsForDay({ versions, changes }, "2026-12-25").sessions).toEqual([
      own(easyRun, "2026-12-25"),
      own(push, "2026-12-21"),
      own(pull, "2026-12-23"),
    ]);
  });

  it("keeps a skipped session in away and nowhere else", () => {
    const skipped = plan({ changes: [{ date: "2026-12-23", session_key: "l", moved_to: null }] });
    expect(sessionsForDay(skipped, "2026-12-23")).toEqual({ sessions: [], away: [{ session: pull, movedTo: null }] });
    expect(sessionsForDay(skipped, "2026-12-24").sessions.map((s) => s.session.key)).toEqual(["r"]);
    expect(sessionsForDay(skipped, "2026-12-30").sessions.map((s) => s.session.key)).toEqual(["l"]);
  });

  it("ignores a move or a skip of rest", () => {
    for (const moved_to of ["2026-12-25", null]) {
      const changed = plan({ changes: [{ date: "2026-12-17", session_key: "r", moved_to }] });
      expect(sessionsForDay(changed, "2026-12-17")).toEqual({ sessions: [own(rest, "2026-12-17")], away: [] });
      expect(sessionsForDay(changed, "2026-12-25")).toEqual({ sessions: [], away: [] });
    }
  });

  describe("the day is edited after its session was moved", () => {
    const changes = [{ date: "2026-12-23", session_key: "l", moved_to: "2026-12-25" }];

    it("stays away when the key is the same", () => {
      const renamed = session("l", "Back and biceps");
      const versions = [{ effective_from: "2026-12-23", days: week({ 3: [renamed] }) }, first];
      expect(sessionsForDay({ versions, changes }, "2026-12-23")).toEqual({
        sessions: [],
        away: [{ session: renamed, movedTo: "2026-12-25" }],
      });
      expect(sessionsForDay({ versions, changes }, "2026-12-25").sessions).toEqual([own(renamed, "2026-12-23")]);
    });

    it("ignores the change when the key is gone", () => {
      const legs = session("g", "Leg day");
      const versions = [{ effective_from: "2026-12-23", days: week({ 3: [legs] }) }, first];
      expect(sessionsForDay({ versions, changes }, "2026-12-23")).toEqual({ sessions: [own(legs, "2026-12-23")], away: [] });
      expect(sessionsForDay({ versions, changes }, "2026-12-25")).toEqual({ sessions: [], away: [] });
    });
  });
});

describe("openSessions", () => {
  const day = "2026-12-23";
  const lift = own(push, day);
  const run = own(easyRun, day);
  const lifted = (name: string | null = null): LoggedForPlan => ({ name, cardioOnly: false });
  const ran = (name: string | null = null): LoggedForPlan => ({ name, cardioOnly: true });

  const jogged = (miles: number): LoggedForPlan => ({ name: null, cardioOnly: false, run: { meters: miles * 1609.344 } });

  it("keeps a run and a lift apart, also as the only session", () => {
    expect(openSessions([lift], [jogged(3)])).toEqual([lift]);
    expect(openSessions([lift], [ran()])).toEqual([lift]);
    expect(openSessions([run], [lifted()])).toEqual([run]);
    expect(openSessions([run], [jogged(1)])).toEqual([]); // whatever the distance
    expect(openSessions([run], [ran()])).toEqual([]);
    expect(openSessions([run, lift], [jogged(5)])).toEqual([lift]);
  });

  it("lets anything logged end a rest day", () => {
    for (const one of [lifted(), ran(), jogged(3)]) expect(openSessions([own(rest, day)], [one])).toEqual([]);
    expect(openSessions([own(rest, day)], [])).toEqual([own(rest, day)]);
  });

  it("closes an activity with a run only when no run is planned", () => {
    const flow = own(yoga, day);
    expect(openSessions([flow], [jogged(3)])).toEqual([]);
    expect(openSessions([run, flow], [jogged(5), jogged(3)])).toEqual([flow]);
  });

  it("gives each of two planned runs the nearest distance", () => {
    const short = own(session("s", "Shakeout", { kind: "run", distance: 2 }), day);
    expect(closedBy([run, short], [jogged(2.2), jogged(5)])).toEqual([short, run]);
    expect(openSessions([run, short], [jogged(2.2)])).toEqual([run]);
  });

  it("compares a distance planned in kilometers, and takes a run without a distance last", () => {
    const tenK = own(session("k", "10K", { kind: "run", distance: 10, distance_unit: "km" }), day);
    const free = own(session("f", "Free run", { kind: "run" }), day);
    expect(closedBy([run, tenK], [jogged(6.2)])).toEqual([tenK]);
    expect(closedBy([free, run], [jogged(1), jogged(9)])).toEqual([run, free]);
  });

  it("does not close a run by name with a lift", () => {
    expect(openSessions([run], [lifted("Easy run")])).toEqual([run]);
    expect(openSessions([run], [ran("Easy run")])).toEqual([]);
  });

  it("does not let a run tick off a lift by taking the activity a workout was named after", () => {
    const pilates = own(session("pi", "Pilates", { kind: "activity" }), day);
    expect(openSessions([lift, pilates], [jogged(3), lifted("Pilates")])).toEqual([lift]);
    expect(openSessions([lift, pilates], [jogged(3), lifted("Pilates"), lifted()])).toEqual([]);
  });

  it("says which session each entry closed, in the order logged", () => {
    expect(closedBy([lift, run], [lifted(), jogged(3), lifted()])).toEqual([lift, run, null]);
    expect(closedBy([own(rest, day)], [jogged(3)])).toEqual([null]);
  });

  it("closes nothing when nothing is logged", () => {
    expect(openSessions([lift], [])).toEqual([lift]);
    expect(openSessions([run, lift], [])).toEqual([run, lift]);
    expect(openSessions([], [lifted()])).toEqual([]);
  });

  it("closes a run and a lift each by its type, in either order", () => {
    for (const both of [[run, lift], [lift, run]]) {
      expect(openSessions(both, [ran()])).toEqual([lift]);
      expect(openSessions(both, [lifted()])).toEqual([run]);
      expect(openSessions(both, [lifted(), ran()])).toEqual([]);
      expect(openSessions(both, [ran(), lifted()])).toEqual([]);
    }
  });

  it("closes by name first, so logging Core leaves Push day open", () => {
    const core = own(session("c", "Core"), day);
    expect(openSessions([lift, core], [lifted("Core")])).toEqual([lift]);
    expect(openSessions([lift, core], [lifted("  core ")])).toEqual([lift]);
    expect(openSessions([lift, core], [lifted("Morning"), lifted("Core")])).toEqual([]);
  });

  it("gives every name its match before anything closes by type", () => {
    const core = own(session("c", "Core"), day);
    // Taken one workout at a time, the unnamed lift would close Push day and leave Core open.
    expect(openSessions([lift, core], [lifted(), ran("Push day")])).toEqual([]);
  });

  it("lets two lifts close one workout only, leaving the run", () => {
    expect(openSessions([run, lift], [lifted(), lifted()])).toEqual([run]);
  });

  it("closes an activity by name, and with a leftover workout", () => {
    const flow = own(yoga, day);
    expect(openSessions([lift, flow], [lifted("yoga")])).toEqual([lift]);
    expect(openSessions([lift, flow], [lifted()])).toEqual([flow]);
    expect(openSessions([lift, flow], [lifted(), lifted()])).toEqual([]);
    expect(openSessions([run, flow], [lifted()])).toEqual([run]);
    expect(openSessions([run, flow], [ran(), ran()])).toEqual([]);
  });
});

describe("moveDays", () => {
  it("runs from tomorrow up to the day before the session comes round again", () => {
    expect(moveDays("2026-12-23", "2026-12-23")).toEqual([
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
      "2026-12-27",
      "2026-12-28",
      "2026-12-29",
    ]);
  });

  it("shrinks as a moved session gets nearer to coming round", () => {
    expect(moveDays("2026-12-23", "2026-12-28")).toEqual(["2026-12-29"]);
    expect(moveDays("2026-12-23", "2026-12-29")).toEqual([]);
  });
});

describe("currentWeek", () => {
  it("is seven empty days with no plan", () => {
    expect(currentWeek({ versions: [], changes: [] })).toEqual(emptyWeek());
  });

  it("is the newest version, even one that starts after today, in any order", () => {
    // Saved as "tomorrow", then seen from a time zone further west.
    const ahead: PlanVersion = { effective_from: "2099-01-01", days: week({ 5: [yoga] }) };
    expect(currentWeek({ versions: [first, ahead, second], changes: [] })).toEqual(ahead.days);
    expect(currentWeek({ versions: [first, second], changes: [] })).toEqual(second.days);
  });
});

describe("weekWithDay", () => {
  it("is six empty days and the new one with no plan", () => {
    expect(weekWithDay({ versions: [], changes: [] }, 3, [pull])).toEqual(week({ 3: [pull] }));
  });

  it("keeps the other days of the newest version", () => {
    expect(weekWithDay(plan({ versions: [first, second] }), 1, [easyRun, push])).toEqual(
      week({ 1: [easyRun, push], 3: second.days[2], 4: [rest] }),
    );
    expect(second.days[0]).toEqual([push]);
  });
});

describe("versionsAfterSave", () => {
  const older: PlanVersion = { effective_from: "2026-12-01", days: emptyWeek() };
  const saved = (effective_from: string): PlanVersion => ({ effective_from, days: week({ 5: [push] }) });

  it("adds a new version first", () => {
    const next = saved("2026-12-30");
    expect(versionsAfterSave([second, first], next)).toEqual([next, second, first]);
  });

  it("replaces the same day's version, drops a later one and sorts newest first", () => {
    const next = saved("2026-12-14");
    expect(versionsAfterSave([older, second, first], next)).toEqual([next, older]);
    expect(versionsAfterSave([older, second, first], saved("2026-12-23")).map((v) => v.effective_from)).toEqual([
      "2026-12-23",
      "2026-12-14",
      "2026-12-01",
    ]);
  });
});

describe("planFromWorkout", () => {
  const set = (reps: number | null, is_warmup = false): SetValues => ({
    reps,
    weight: 100,
    weight_unit: "lb",
    seconds: null,
    distance: null,
    distance_unit: "mi",
    is_warmup,
  });
  const one = (kind: ExerciseKind, sets: SetValues[]) => planFromWorkout([{ exercise: exercise(kind), sets }])[0]!;

  it("counts working sets and takes the rep range done", () => {
    for (const kind of ["weight_reps", "bodyweight"] as const) {
      expect(one(kind, [set(15, true), set(8), set(8), set(10)])).toEqual({ exercise: exercise(kind), sets: 3, reps_min: 8, reps_max: 10 });
    }
  });

  it("plans sets only for a hold or cardio", () => {
    for (const kind of ["hold", "cardio"] as const) {
      expect(one(kind, [set(8), set(8)])).toMatchObject({ sets: 2, reps_min: null, reps_max: null });
    }
  });

  it("leaves reps out when a working set has none", () => {
    expect(one("weight_reps", [set(8), set(null)])).toMatchObject({ sets: 2, reps_min: null, reps_max: null });
    expect(one("weight_reps", [set(8), set(0)])).toMatchObject({ sets: 2, reps_min: null, reps_max: null });
  });

  it("is 1 set and no reps with only warm-ups or nothing", () => {
    expect(one("weight_reps", [set(8, true)])).toMatchObject({ sets: 1, reps_min: null, reps_max: null });
    expect(one("weight_reps", [])).toMatchObject({ sets: 1, reps_min: null, reps_max: null });
  });

  it("stays inside the limits", () => {
    expect(one("weight_reps", Array.from({ length: 25 }, () => set(150)))).toMatchObject({ sets: 20, reps_min: 100, reps_max: 100 });
    const many = Array.from({ length: 31 }, (_, i) => ({ exercise: exercise("weight_reps", `ex-${i}`), sets: [set(5)] }));
    const planned = planFromWorkout(many);
    expect(planned).toHaveLength(30);
    expect(planned.map((e) => e.exercise.id)).toEqual(many.slice(0, 30).map((e) => e.exercise.id));
  });
});

describe("sessionSummary", () => {
  it("counts a workout's exercises", () => {
    expect(sessionSummary(session("p", "Push day", { exercises: Array.from({ length: 5 }, planned) }))).toBe("Push day · 5 exercises");
    expect(sessionSummary(session("p", "Push day", { exercises: [planned()] }))).toBe("Push day · 1 exercise");
    expect(sessionSummary(push)).toBe("Push day");
  });

  it("gives a run its distance, to two decimals at most", () => {
    expect(sessionSummary(easyRun)).toBe("Easy run · 5 mi");
    expect(sessionSummary(session("e", "Tempo", { kind: "run", distance: 6.2 }))).toBe("Tempo · 6.2 mi");
    expect(sessionSummary(session("e", "Tempo", { kind: "run", distance: 6.21371, distance_unit: "km" }))).toBe("Tempo · 6.21 km");
    expect(sessionSummary(session("e", "Tempo", { kind: "run", distance: 5, distance_unit: "km" }))).toBe("Tempo · 5 km");
    expect(sessionSummary(session("e", "Jog", { kind: "run" }))).toBe("Jog");
  });

  it("is the name of an activity, and Rest day for rest", () => {
    expect(sessionSummary(yoga)).toBe("Yoga");
    expect(sessionSummary(rest)).toBe("Rest day");
  });
});
