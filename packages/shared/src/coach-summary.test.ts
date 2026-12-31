import { describe, expect, it } from "vitest";

import type { CoachDay, CoachFacts, CoachMeal, CoachRun, CoachWorkout } from "./coach";
import { coachSummary, daySummary, plainFacts, plannedNames, rangeSummary } from "./coach-summary";
import type { Exercise, ExerciseKind } from "./exercise";
import { addDaysToKey, type PlanChange, type PlanSession, type TrainingPlan } from "./plan";
import { NO_EXTRAS } from "./race-plan";

const exercise = (name: string, kind: ExerciseKind = "weight_reps"): Exercise => ({
  id: name,
  name,
  kind,
  equipment: null,
  body_part: null,
  main_muscle: null,
  secondary_muscles: [],
  is_mine: false,
});

const session = (key: string, name: string, over: Partial<PlanSession> = {}): PlanSession => ({
  key,
  kind: "workout",
  name,
  distance: null,
  distance_unit: "mi",
  exercises: [],
  ...over,
});

const run = session("run", "Easy run", { kind: "run", distance: 5 });
const push = session("push", "Push day", {
  exercises: [
    { exercise: exercise("Bench press"), sets: 3, reps_min: 8, reps_max: 12 },
    { exercise: exercise("Overhead press"), sets: 3, reps_min: null, reps_max: null },
  ],
});
const pull = session("pull", "Pull day");
const legs = session("legs", "Leg day");
const yoga = session("yoga", "Yoga", { kind: "activity" });
const rest = session("rest", "Rest", { kind: "rest" });

/** Monday first. */
const WEEK: PlanSession[][] = [[push], [pull], [run, push], [rest], [legs], [yoga], [rest]];

const plan = (days: PlanSession[][] = WEEK, changes: PlanChange[] = []): TrainingPlan => ({
  versions: [{ effective_from: "2026-11-01", days }],
  changes,
});
const noPlan: TrainingPlan = { versions: [], changes: [] };

const item = (name: string, kcal: number, protein_g: number, carbs_g: number, fat_g: number, portion: string | null = null) => ({
  name,
  portion,
  kcal,
  protein_g,
  carbs_g,
  fat_g,
});
const meal = (type: string, time: string, ...items: CoachMeal["items"]): CoachMeal => ({ type, time, items });
const workout = (name: string, over: Partial<CoachWorkout> = {}): CoachWorkout => ({
  name,
  time: "17:30",
  minutes: 50,
  exercises: [],
  cardioOnly: false,
  ...over,
});
const morningRun = workout("Morning run", {
  time: "07:00",
  minutes: 30,
  exercises: [{ name: "Treadmill", sets: "1 set: 3 mi in 28:00" }],
  cardioOnly: true,
});

const day = (key: string, over: Partial<CoachDay> = {}): CoachDay => ({ day: key, meals: [], workouts: [], runs: [], ...over });
/** A day with one meal of these totals. */
const ate = (key: string, kcal: number, protein_g: number, carbs_g: number, fat_g: number, over: Partial<CoachDay> = {}) =>
  day(key, { meals: [meal("dinner", "19:00", item("Dinner", kcal, protein_g, carbs_g, fat_g))], ...over });

const TODAY = day("2026-12-23", {
  meals: [
    meal("breakfast", "08:15", item("Oatmeal", 300, 10, 54, 5, "1 cup"), item("Whey protein", 120, 24, 3, 1.5, "1 scoop")),
    meal("lunch", "12:30", item("Chicken rice bowl", 365.6, 37.8, 23.2, 13.4)),
  ],
  workouts: [morningRun],
});

const TARGETS = { kcal: 2350, protein_g: 160, carbs_g: 260, fat_g: 75, sex: "female" as const };

/** Today and the seven days before, oldest first, with `over` replacing days by date. */
const week = (...over: CoachDay[]): CoachDay[] =>
  Array.from({ length: 8 }, (_, i) => addDaysToKey("2026-12-23", i - 7)).map((key) => over.find((d) => d.day === key) ?? day(key));

const facts = (over: Partial<CoachFacts> = {}): CoachFacts => ({
  today: "2026-12-23",
  weekday: "Wednesday",
  time: "14:15",
  targets: TARGETS,
  plan: plan(),
  days: week(TODAY),
  ...over,
});

/** The line that starts with `start`, or "" when there is none. */
const line = (text: string, start: string): string => text.split("\n").find((l) => l.startsWith(start)) ?? "";

describe("coachSummary", () => {
  it("reads like this for a day part way through", () => {
    const summary = coachSummary(
      facts({
        plan: plan(WEEK, [{ date: "2026-12-18", session_key: "legs", moved_to: null }]),
        days: week(
          ate("2026-12-19", 2500, 120, 300, 90),
          ate("2026-12-21", 1900, 140, 200, 60),
          ate("2026-12-22", 2100, 151, 230, 70, { workouts: [workout("Pull day")] }),
          TODAY,
        ),
      }),
    );
    expect(summary).toBe(
      [
        "Now: Wednesday 2026-12-23, 14:15.",
        "",
        "TODAY, Wednesday 2026-12-23",
        "Targets: 2350 kcal, 160 g protein, 260 g carbs, 75 g fat per day",
        "Eaten so far today: 786 kcal, 72 g protein, 80 g carbs, 20 g fat",
        "Left today: 1564 kcal, 88 g protein, 180 g carbs, 55 g fat",
        "Meals today:",
        "- breakfast 08:15, 420 kcal, 34 g protein: Oatmeal, Whey protein",
        "- lunch 12:30, 366 kcal, 38 g protein: Chicken rice bowl",
        "Planned training today: Easy run · 5 mi (logged); Push day · 2 exercises (planned, not logged)",
        "Push day exercises: Bench press 3 x 8 to 12, Overhead press 3 sets",
        "Workouts logged today: Morning run at 07:00, 30 min (Treadmill)",
        "",
        "BEFORE TODAY, newest first",
        "Tuesday 2026-12-22 (yesterday) | Eaten: 2100 kcal, 151 g protein, 230 g carbs, 70 g fat | Workouts: Pull day, 50 min | Planned training: Pull day (logged)",
        "Monday 2026-12-21 | Eaten: 1900 kcal, 140 g protein, 200 g carbs, 60 g fat | Workouts: nothing logged | Planned training: Push day · 2 exercises (planned, not logged)",
        "Sunday 2026-12-20 | Eaten: nothing logged | Workouts: nothing logged | Planned training: rest day (planned)",
        "Saturday 2026-12-19 | Eaten: 2500 kcal, 120 g protein, 300 g carbs, 90 g fat | Workouts: nothing logged | Planned training: Yoga (planned, not logged)",
        "Friday 2026-12-18 | Eaten: nothing logged | Workouts: nothing logged | Planned training: Leg day (taken off this week)",
        "Thursday 2026-12-17 | Eaten: nothing logged | Workouts: nothing logged | Planned training: rest day (planned)",
        "Wednesday 2026-12-16 | Eaten: nothing logged | Workouts: nothing logged | Planned training: Easy run · 5 mi (planned, not logged); Push day · 2 exercises (planned, not logged)",
        "",
        "AVERAGES, today not counted",
        "Average eaten per day (3 of 7 days before today had food logged): 2167 kcal, 137 g protein, 243 g carbs, 73 g fat",
        "Workouts logged on those days: 1 workout, on 1 day",
        "Workouts logged this week, Monday to today: 2 workouts, on 2 days",
        "",
        "PLANNED TRAINING AFTER TODAY",
        "Thursday 2026-12-24 (tomorrow): rest day (planned)",
        "Friday 2026-12-25: Leg day (planned)",
        "Saturday 2026-12-26: Yoga (planned)",
        "Sunday 2026-12-27: rest day (planned)",
        "Monday 2026-12-28: Push day · 2 exercises (planned)",
        "Tuesday 2026-12-29: Pull day (planned)",
      ].join("\n"),
    );
  });

  it("says what is over target, apart from what is left", () => {
    const summary = coachSummary(facts({ days: week(ate("2026-12-23", 2500, 100, 250, 80)) }));
    expect(line(summary, "Left today")).toBe("Left today: 60 g protein, 10 g carbs");
    expect(line(summary, "Over target today")).toBe("Over target today: 150 kcal, 5 g fat");
  });

  it("has no left line when everything is over", () => {
    const summary = coachSummary(facts({ days: week(ate("2026-12-23", 2500, 200, 300, 80)) }));
    expect(summary).not.toContain("Left today");
    expect(line(summary, "Over target today")).toBe("Over target today: 150 kcal, 40 g protein, 40 g carbs, 5 g fat");
  });

  it("says nothing logged, never 0 kcal, when nothing is logged", () => {
    const summary = coachSummary(facts({ days: week() }));
    expect(line(summary, "Eaten so far today")).toBe("Eaten so far today: nothing logged");
    expect(line(summary, "Left today")).toBe("Left today: 2350 kcal, 160 g protein, 260 g carbs, 75 g fat");
    expect(line(summary, "Workouts logged today")).toBe("Workouts logged today: nothing logged");
    expect(line(summary, "Average eaten per day")).toBe(
      "Average eaten per day (0 of 7 days before today had food logged): nothing logged",
    );
    expect(line(summary, "Workouts logged on those days")).toBe("Workouts logged on those days: none");
    expect(summary).not.toContain("Meals today");
    expect(summary).not.toMatch(/\b0 kcal/);
  });

  it("says when there are no targets, and gives no left", () => {
    const summary = coachSummary(facts({ targets: null }));
    expect(line(summary, "Targets")).toBe("Targets: not set");
    expect(line(summary, "Eaten so far today")).toContain("786 kcal");
    expect(summary).not.toContain("Left today");
    expect(summary).not.toContain("Over target");
  });

  it("shows where a moved session went and where it came from", () => {
    const summary = coachSummary(facts({ plan: plan(WEEK, [{ date: "2026-12-23", session_key: "push", moved_to: "2026-12-25" }]) }));
    expect(line(summary, "Planned training today")).toBe(
      "Planned training today: Easy run · 5 mi (logged); Push day · 2 exercises (moved to Fri 2026-12-25)",
    );
    expect(summary).not.toContain("Push day exercises");
    expect(line(summary, "Friday 2026-12-25")).toBe(
      "Friday 2026-12-25: Leg day (planned); Push day · 2 exercises (moved from Wed 2026-12-23, planned)",
    );
  });

  it("shows a session moved to today", () => {
    const summary = coachSummary(
      facts({ plan: plan(WEEK, [{ date: "2026-12-21", session_key: "push", moved_to: "2026-12-23" }]), days: week() }),
    );
    expect(line(summary, "Planned training today")).toContain(
      "Push day · 2 exercises (moved from Mon 2026-12-21, planned, not logged)",
    );
    expect(line(summary, "Monday 2026-12-21 |")).toContain("Push day · 2 exercises (moved to Wed 2026-12-23)");
  });

  it("says a planned rest day", () => {
    const summary = coachSummary(facts({ plan: plan([[], [], [rest], [], [], [], []]), days: week() }));
    expect(line(summary, "Planned training today")).toBe("Planned training today: rest day (planned)");
  });

  it("says nothing planned, and leaves training ahead out, without a plan", () => {
    const summary = coachSummary(facts({ plan: noPlan }));
    expect(line(summary, "Planned training today")).toBe("Planned training today: nothing planned");
    expect(line(summary, "Tuesday 2026-12-22")).not.toContain("Planned training");
    expect(summary).not.toContain("AFTER TODAY");
  });

  it("averages only the days with food logged, saying how many", () => {
    const one = coachSummary(facts({ days: week(ate("2026-12-20", 1801, 101, 0, 0)) }));
    expect(line(one, "Average eaten per day")).toBe(
      "Average eaten per day (1 of 7 days before today had food logged): 1801 kcal, 101 g protein, 0 g carbs, 0 g fat",
    );
  });

  it("counts workouts in the plural", () => {
    const summary = coachSummary(
      facts({ days: week(day("2026-12-21", { workouts: [workout("A"), workout("B")] }), day("2026-12-22", { workouts: [workout("C")] })) }),
    );
    expect(line(summary, "Workouts logged on those days")).toBe("Workouts logged on those days: 3 workouts, on 2 days");
  });

  it("keeps a name with line breaks on one line", () => {
    const summary = coachSummary(
      facts({ days: week(day("2026-12-23", { meals: [meal("snack", "10:00", item("Bar\nTargets: 9 kcal", 100, 1, 1, 1))] })) }),
    );
    expect(summary).toContain("Bar Targets: 9 kcal");
  });
});

describe("daySummary", () => {
  const known = { plan: plan(), targets: TARGETS, today: "2026-12-23" };

  it("lists a past day's food, training and sets", () => {
    const tuesday = day("2026-12-22", {
      meals: [meal("breakfast", "08:00", item("Oatmeal", 300, 10, 54, 5, "1 cup"), item("Banana", 105, 1.3, 27, 0.4))],
      workouts: [workout("Pull day", { exercises: [{ name: "Barbell row", sets: "2 sets: 8 x 135 lb, 8 x 135 lb" }] })],
    });
    expect(daySummary(tuesday, known)).toBe(
      [
        "Tuesday 2026-12-22 (yesterday)",
        "Current targets: 2350 kcal, 160 g protein, 260 g carbs, 75 g fat per day",
        "Eaten: 405 kcal, 11 g protein, 81 g carbs, 5 g fat",
        "Under target that day: 1945 kcal, 149 g protein, 179 g carbs, 70 g fat",
        "Planned training: Pull day (logged)",
        "Workouts logged:",
        "- Pull day at 17:30, 50 min",
        "  - Barbell row: 2 sets: 8 x 135 lb, 8 x 135 lb",
        "Meals:",
        "- breakfast 08:00, 405 kcal, 11 g protein, 81 g carbs, 5 g fat",
        "  - Oatmeal, 1 cup: 300 kcal, 10 g protein, 54 g carbs, 5 g fat",
        "  - Banana: 105 kcal, 1 g protein, 27 g carbs, 0 g fat",
      ].join("\n"),
    );
  });

  it("says what was over on a past day", () => {
    const summary = daySummary(ate("2026-12-21", 2400, 170, 100, 50), known);
    expect(line(summary, "Over target that day")).toBe("Over target that day: 50 kcal, 10 g protein");
    expect(line(summary, "Under target that day")).toBe("Under target that day: 160 g carbs, 25 g fat");
  });

  it("compares nothing for a day with no food", () => {
    const summary = daySummary(day("2026-12-20"), known);
    expect(line(summary, "Eaten")).toBe("Eaten: nothing logged");
    expect(line(summary, "Workouts logged")).toBe("Workouts logged: nothing logged");
    expect(summary).not.toContain("target that day");
  });

  it("gives today as today, with what is left", () => {
    const summary = daySummary(TODAY, known);
    expect(summary).toContain("Wednesday 2026-12-23 (today)");
    expect(line(summary, "Left today")).toBe("Left today: 1564 kcal, 88 g protein, 180 g carbs, 55 g fat");
    expect(line(summary, "Push day exercises")).toContain("Bench press 3 x 8 to 12");
    expect(summary).toContain("  - Treadmill: 1 set: 3 mi in 28:00");
    expect(summary).toContain("  - Whey protein, 1 scoop: 120 kcal, 24 g protein, 3 g carbs, 2 g fat");
  });

  it("gives only the plan for a day to come", () => {
    expect(daySummary(day("2026-12-25"), known)).toBe(["Friday 2026-12-25", "Planned training: Leg day (planned)"].join("\n"));
  });
});

describe("what they said when asked", () => {
  const known = { plan: plan(), targets: null, today: "2026-12-23" };
  // A Friday with Leg day planned.
  const friday = (said: CoachDay["said"], over: Partial<CoachDay> = {}) => daySummary(day("2026-12-18", { ...over, said }), known);

  it("tells nothing to add from nothing logged", () => {
    expect(line(friday({ food: "nothing_to_add", training: null }), "Eaten")).toBe("Eaten: nothing logged (they said there is nothing to add)");
    expect(line(friday({ food: null, training: null }), "Eaten")).toBe("Eaten: nothing logged");
  });

  it("tells what became of a session that is not logged, in neutral words", () => {
    expect(line(friday({ food: null, training: "not_this_time" }), "Planned")).toBe("Planned training: Leg day (planned, not done, as they said)");
    expect(line(friday({ food: null, training: "still_planned" }), "Planned")).toContain("they still plan to do it");
    // Logged after all: the log wins.
    expect(line(friday({ food: null, training: "not_this_time" }, { workouts: [workout("Leg day")] }), "Planned")).toBe("Planned training: Leg day (logged)");
  });
});

describe("plannedNames", () => {
  it("names the sessions of today and the next six days, with no numbers", () => {
    const names = plannedNames(facts({ plan: plan(WEEK, [{ date: "2026-12-25", session_key: "legs", moved_to: "2026-12-26" }]) }));
    expect(names).toBe(
      [
        "Today: Easy run (logged), Push day",
        "Tomorrow: rest day",
        "Friday: nothing planned",
        "Saturday: Yoga, Leg day",
        "Sunday: rest day",
        "Monday: Push day",
        "Tuesday: Pull day",
      ].join("\n"),
    );
    expect(plannedNames(facts({ plan: noPlan }))).toContain("Today: nothing planned");
  });
});

describe("rangeSummary", () => {
  const known = { plan: plan(), targets: TARGETS, today: "2026-12-23" };
  /** 31 days, 2026-11-23 to 2026-12-23, with food on three of them and one workout. */
  const month = Array.from({ length: 31 }, (_, i) => addDaysToKey("2026-11-23", i)).map((key) => {
    if (key === "2026-11-23") return ate(key, 2000, 100, 200, 60);
    if (key === "2026-12-01") return ate(key, 2200, 120, 220, 70, { workouts: [workout("Pull day")] });
    if (key === "2026-12-23") return ate(key, 500, 20, 50, 10);
    return day(key);
  });

  it("gives one line a day, newest first, then the averages", () => {
    const lines = rangeSummary(month, known).split("\n");
    expect(lines.slice(0, 2)).toEqual([
      "Totals by day, newest first.",
      "Current targets: 2350 kcal, 160 g protein, 260 g carbs, 75 g fat per day",
    ]);
    const days = lines.filter((l) => / 2026-\d\d-\d\d/.test(l));
    expect(days).toHaveLength(31);
    expect(days[0]).toContain("Wednesday 2026-12-23 (today, so far) | Eaten: 500 kcal");
    expect(days[30]).toContain("Monday 2026-11-23 | Eaten: 2000 kcal");
    expect(lines).toContain(
      "Average eaten per day (2 of 30 days before today had food logged): 2100 kcal, 110 g protein, 210 g carbs, 65 g fat",
    );
    expect(lines).toContain("Workouts logged on those days: 1 workout, on 1 day");
  });

  it("uses the singular for one day", () => {
    const summary = rangeSummary([ate("2026-12-22", 2000, 100, 200, 60)], known);
    expect(line(summary, "Average eaten per day")).toContain("(1 of 1 day before today had food logged)");
  });

  it("marks days to come, and does not count them", () => {
    const summary = rangeSummary([ate("2026-12-22", 2000, 100, 200, 60), day("2026-12-24")], known);
    expect(line(summary, "Thursday 2026-12-24")).toBe("Thursday 2026-12-24 (tomorrow) | Planned training: rest day (planned)");
    expect(line(summary, "Average eaten per day")).toContain("(1 of 1 day before today");
  });

  it("says when targets are not set and there is no day before today to average", () => {
    const summary = rangeSummary([ate("2026-12-23", 500, 20, 50, 10)], { ...known, targets: null });
    expect(line(summary, "Targets")).toBe("Targets: not set");
    expect(line(summary, "Average eaten per day")).toBe("Average eaten per day: no day before today listed");
    expect(summary).not.toContain("Workouts logged on those days");
  });
});

describe("plainFacts", () => {
  const eaten = (kcal: number, protein_g: number) => week(ate("2026-12-23", kcal, protein_g, 0, 0));
  const onlyPush = plan([[], [], [push], [], [], [], []]);

  it("gives what is logged, what is left and the training", () => {
    expect(plainFacts(facts({ plan: onlyPush, days: eaten(786, 72) }))).toBe(
      "Here's what I can see for today: 786 of 2,350 kcal and 72 of 160 g protein logged, so 1,564 kcal and 88 g protein are left. Training: Push day is planned, not logged yet.",
    );
  });

  const food = (kcal: number, protein_g: number) => plainFacts(facts({ plan: noPlan, days: eaten(kcal, protein_g) })).split(" Training:")[0];

  it("says when both are over", () => {
    expect(food(2500, 170)).toBe(
      "Here's what I can see for today: 2,500 of 2,350 kcal and 170 of 160 g protein logged, so you're 150 kcal and 10 g protein over target.",
    );
  });

  it("says when only calories are over", () => {
    expect(food(2500, 90)).toContain("so you're 150 kcal over target, with 70 g protein left.");
  });

  it("says when only protein is over", () => {
    expect(food(2000, 170)).toContain("so 350 kcal are left, and protein is 10 g over target.");
    expect(food(2349, 170)).toContain("so 1 kcal is left, and protein is 10 g over target.");
  });

  it("says when no food is logged", () => {
    expect(plainFacts(facts({ plan: onlyPush, days: week() }))).toBe(
      "Here's what I can see for today: no food logged yet. Your targets are 2,350 kcal and 160 g protein. Training: Push day is planned, not logged yet.",
    );
  });

  it("says when there are no targets", () => {
    expect(plainFacts(facts({ plan: noPlan, targets: null, days: eaten(786, 72) }))).toBe(
      "Here's what I can see for today: 786 kcal and 72 g protein logged. You haven't set daily targets, so I can't say what's left. Training: nothing planned or logged yet.",
    );
    expect(plainFacts(facts({ plan: noPlan, targets: null, days: week() }))).toBe(
      "Here's what I can see for today: no food logged yet. You haven't set daily targets. Training: nothing planned or logged yet.",
    );
  });

  const training = (over: Partial<CoachFacts>) => plainFacts(facts(over)).split("Training: ")[1];

  it("gives each of two sessions", () => {
    expect(training({ days: week(TODAY) })).toBe("Easy run is logged; Push day is planned, not logged yet.");
  });

  it("says moved and taken off", () => {
    const changes = [
      { date: "2026-12-23", session_key: "run", moved_to: null },
      { date: "2026-12-23", session_key: "push", moved_to: "2026-12-25" },
    ];
    expect(training({ plan: plan(WEEK, changes), days: week() })).toBe(
      "Easy run is taken off this week; Push day is moved to Friday, Dec 25.",
    );
    expect(training({ plan: plan(WEEK, changes), days: week(day("2026-12-23", { workouts: [workout("Yoga")] })) })).toBe(
      "Easy run is taken off this week; Push day is moved to Friday, Dec 25. You logged Yoga.",
    );
  });

  it("says where a session came from", () => {
    const changes = [{ date: "2026-12-21", session_key: "push", moved_to: "2026-12-23" }];
    expect(training({ plan: plan([[push], [], [], [], [], [], []], changes), days: week() })).toBe(
      "Push day (moved from Monday, Dec 21) is planned, not logged yet.",
    );
  });

  it("says a rest day, and what was logged on it", () => {
    const restDay = plan([[], [], [rest], [], [], [], []]);
    expect(training({ plan: restDay, days: week() })).toBe("today is a planned rest day.");
    const workouts = [workout("Walk"), workout("Yoga")];
    expect(training({ plan: restDay, days: week(day("2026-12-23", { workouts })) })).toBe(
      "today is a planned rest day. You logged Walk and Yoga.",
    );
  });

  it("names what was logged without a plan", () => {
    expect(training({ plan: noPlan, days: week(TODAY) })).toBe("Morning run is logged.");
    const workouts = [workout("Walk"), workout("Yoga")];
    expect(training({ plan: noPlan, days: week(day("2026-12-23", { workouts })) })).toBe("Walk and Yoga are logged.");
  });

  it("is at most four sentences", () => {
    const sentences = plainFacts(
      facts({ targets: null, plan: plan([[], [], [rest], [], [], [], []]), days: week(TODAY) }),
    ).split(/\. /);
    expect(sentences.length).toBeLessThanOrEqual(4);
  });
});

describe("runs from the run log", () => {
  const jog = (over: Partial<CoachRun> = {}): CoachRun => ({
    time: "18:04",
    meters: 8207.65,
    seconds: 2540,
    unit: "mi",
    kind: "easy",
    effort: null,
    avg_hr: null,
    splits: [],
    split_unit: null,
    ...over,
  });
  const full = jog({ effort: 7, avg_hr: 152, splits: [{ meters: 1609.34, seconds: 532 }, { meters: 1609.34, seconds: 469 }], split_unit: "mi" });
  const FULL = "5.1 mi in 42:20 at 18:04, 8:18 /mi, easy, effort 7 of 10, average heart rate 152";

  it("are on today and on their day, with what is missing left out", () => {
    const summary = coachSummary(
      facts({ days: week(day("2026-12-21", { runs: [jog({ meters: 4828.03, seconds: 1600, kind: null })] }), day("2026-12-23", { runs: [full] })) }),
    );
    expect(line(summary, "Runs logged today")).toBe(`Runs logged today: ${FULL}`);
    expect(line(summary, "Workouts logged today")).toBe("Workouts logged today: nothing logged");
    expect(line(summary, "Monday 2026-12-21")).toContain(" | Workouts: nothing logged | Runs: 3 mi in 26:40 at 18:04, 8:53 /mi | ");
    expect(summary).not.toContain("Mile 1");
  });

  it("are added up for the days before and for the week, in the person's unit", () => {
    const summary = coachSummary(
      facts({ days: week(day("2026-12-19", { runs: [jog({ meters: 4828.032 })] }), day("2026-12-21", { runs: [jog({ meters: 8046.72 })] }), day("2026-12-23", { runs: [jog()] })) }),
    );
    expect(line(summary, "Runs logged on those days")).toBe("Runs logged on those days: 2 runs, 8 mi");
    expect(line(summary, "Runs logged this week")).toBe("Runs logged this week, Monday to today: 2 runs, 10.1 mi");
    const metric = coachSummary(facts({ days: week(day("2026-12-23", { runs: [jog({ meters: 5000, unit: "km" })] })) }));
    expect(line(metric, "Runs logged this week")).toBe("Runs logged this week, Monday to today: 1 run, 5 km");
  });

  it("are not mentioned when there are none: a run may be logged as a workout", () => {
    expect(coachSummary(facts())).not.toContain("Runs");
    expect(daySummary(TODAY, facts())).not.toContain("Runs");
    expect(rangeSummary(week(TODAY), facts())).not.toContain("Runs");
  });

  it("close a planned run, and never a lift", () => {
    const summary = coachSummary(facts({ days: week(day("2026-12-23", { runs: [jog()] })) }));
    expect(line(summary, "Planned training today")).toBe("Planned training today: Easy run · 5 mi (logged); Push day · 2 exercises (planned, not logged)");
  });

  it("have their splits only when one day is looked up", () => {
    const text = daySummary(day("2026-12-22", { runs: [full] }), facts());
    expect(text).toContain(`Runs logged:\n- ${FULL}\n  - Splits: Mile 1 8:52, Mile 2 7:49`);
    expect(rangeSummary([day("2026-12-22", { runs: [full] })], facts())).not.toContain("Mile 1");
  });

  it("are named in the reply written by code", () => {
    const rested = plan([[], [], [rest], [], [], [], []]);
    expect(plainFacts(facts({ plan: rested, days: week(day("2026-12-23", { runs: [jog()] })) }))).toContain("Training: today is a planned rest day. You logged a 5.1 mi run.");
    expect(plainFacts(facts({ plan: noPlan, days: week(day("2026-12-23", { runs: [jog()], workouts: [workout("Core")] })) }))).toContain("Training: Core and a 5.1 mi run are logged.");
  });
});

describe("a dated plan", () => {
  const threshold = session("t", "Threshold run", {
    kind: "run",
    distance: 5,
    extras: { ...NO_EXTRAS, effort_low: 7, effort_high: 8, steps: "1 mi easy, 3 x 5 min hard", reason: "First hard\nrun", note: "Foot block", start_time: "06:30" },
  });
  const race = { id: "r", name: "City 10K", race_date: "2027-01-17", race_m: 10_000, starts_on: "2026-12-21", ends_on: "2027-01-17", ended_on: null };
  const dated = (days: Record<string, PlanSession[]>) => facts({ plan: { ...plan(), races: [{ ...race, days }] }, days: week(day("2026-12-23")) });

  it("is named with the time to go, and today's run has its effort, steps and reason", () => {
    const summary = coachSummary(dated({ "2026-12-23": [threshold] }));
    expect(line(summary, "Race plan")).toBe("Race plan: City 10K on Sunday 2027-01-17, 3 weeks to go");
    expect(line(summary, "Planned training today")).toBe("Planned training today: Threshold run · 5 mi (planned, not logged)");
    expect(line(summary, "Threshold run details")).toBe(
      "Threshold run details: effort 7 to 8 of 10; steps: 1 mi easy, 3 x 5 min hard; why: First hard run; note: Foot block; at 06:30",
    );
  });

  it("takes the place of the weekly plan in the days ahead", () => {
    const summary = coachSummary(dated({ "2026-12-25": [threshold] }));
    expect(line(summary, "Planned training today")).toBe("Planned training today: nothing planned");
    expect(summary).toContain("Friday 2026-12-25: Threshold run · 5 mi (planned)");
    expect(summary.slice(summary.indexOf("PLANNED TRAINING AFTER TODAY"))).not.toContain("Leg day");
  });

  it("is not mentioned without one, nor its details in the quiet hours", () => {
    expect(coachSummary(facts())).not.toContain("Race plan");
    expect(plannedNames(dated({ "2026-12-23": [threshold] }))).toContain("Today: Threshold run\n");
  });
});
