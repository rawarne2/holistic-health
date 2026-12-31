import { createClient } from "@supabase/supabase-js";
import type { CoachFacts, SetValues } from "@hh/shared";
import { describe, expect, it } from "vitest";
import type { AuthedUser } from "@/lib/auth";
import { clockIn, coachTools, groupDays, loadFacts, setsText, withAnswers, type MealRow, type RunRow, type WorkoutRow } from "./coach-data";

const NEW_YORK = "America/New_York";

/** A signed-in user whose database answers each table with fixed rows, and the requests it was sent. */
function database(tables: Record<string, unknown[]>, status = 200) {
  const requests: URL[] = [];
  const supabase = createClient("http://db.test", "key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const url = new URL(input instanceof Request ? input.url : input);
        requests.push(url);
        const rows = tables[url.pathname.split("/").at(-1)!] ?? [];
        return Response.json(status === 200 ? rows : { message: "secret oatmeal", code: "57014" }, { status });
      },
    },
  });
  const user: AuthedUser = { userId: "user-1", supabase };
  const sent = (table: string) => requests.filter((url) => url.pathname.endsWith(`/${table}`));
  return { user, requests, sent };
}

const mealRow = (eaten_at: string, name = "Oatmeal", overrides: Partial<MealRow["meal_items"][number]> = {}): MealRow => ({
  eaten_at,
  meal_type: "snack",
  meal_items: [
    { position: 0, name, amount: 240, basis_unit: "g", portion_label: "1 bowl", kcal: 168, protein_g: 6, carbs_g: 28.8, fat_g: 3.6, ...overrides },
  ],
});

const set = (overrides: Partial<SetValues> = {}): SetValues => ({
  reps: null,
  weight: null,
  weight_unit: "lb",
  seconds: null,
  distance: null,
  distance_unit: "mi",
  is_warmup: false,
  ...overrides,
});

const setRow = (
  exercise_position: number,
  set_position: number,
  name: string,
  overrides: Partial<SetValues> = {},
  kind: "weight_reps" | "bodyweight" | "hold" | "cardio" = "weight_reps",
): WorkoutRow["workout_sets"][number] => ({
  ...set(overrides),
  exercise_position,
  set_position,
  exercises: { name, kind, main_muscle: "chest", secondary_muscles: [] },
});

describe("clockIn", () => {
  it("gives the user's local day, weekday and 24-hour time", () => {
    expect(clockIn(NEW_YORK)(new Date("2026-12-24T04:30:00Z"))).toEqual({ day: "2026-12-23", weekday: "Wednesday", time: "23:30" });
    expect(clockIn("Asia/Tokyo")(new Date("2026-12-23T15:05:00Z"))).toEqual({ day: "2026-12-24", weekday: "Thursday", time: "00:05" });
  });
});

describe("groupDays", () => {
  const days = ["2026-12-22", "2026-12-23", "2026-12-24"];

  it("puts an 11:30 pm meal on the user's day, not the server's, and lists empty days", () => {
    const grouped = groupDays(days, [mealRow("2026-12-24T04:30:00+00:00")], [], [], clockIn(NEW_YORK), "mi");
    expect(grouped.map((d) => [d.day, d.meals.map((m) => m.time)])).toEqual([
      ["2026-12-22", []],
      ["2026-12-23", ["23:30"]],
      ["2026-12-24", []],
    ]);
  });

  it("leaves out what falls on a local day outside the list", () => {
    const grouped = groupDays(["2026-12-23"], [mealRow("2026-12-23T04:59:00+00:00"), mealRow("2026-12-24T05:00:00+00:00")], [], [], clockIn(NEW_YORK), "mi");
    expect(grouped).toEqual([{ day: "2026-12-23", meals: [], workouts: [], runs: [] }]);
  });

  it("keeps days and order right through both clock changes", () => {
    // Nov 1, 2026: 1:30 happens twice, and the day is 25 hours long.
    const autumn = [mealRow("2026-11-02T04:30:00Z", "Late"), mealRow("2026-11-01T06:30:00Z", "Second"), mealRow("2026-11-01T05:30:00Z", "First")];
    const [nov1, nov2] = groupDays(["2026-11-01", "2026-11-02"], autumn, [], [], clockIn(NEW_YORK), "mi");
    expect(nov1!.meals.map((m) => [m.items[0]!.name, m.time])).toEqual([["First", "01:30"], ["Second", "01:30"], ["Late", "23:30"]]);
    expect(nov2!.meals).toEqual([]);

    // Mar 14, 2027: 2:00 to 3:00 does not happen, and the day is 23 hours long.
    const spring = [mealRow("2027-03-14T04:59:00Z", "Before"), mealRow("2027-03-15T03:30:00Z", "Late"), mealRow("2027-03-15T04:00:00Z", "After")];
    const grouped = groupDays(["2027-03-13", "2027-03-14", "2027-03-15"], spring, [], [], clockIn(NEW_YORK), "mi");
    expect(grouped.map((d) => d.meals.map((m) => m.items[0]!.name))).toEqual([["Before"], ["Late"], ["After"]]);
  });

  it("lists a meal's items in order with their portions", () => {
    const meal = mealRow("2026-12-23T13:15:00Z");
    meal.meal_type = "breakfast";
    meal.meal_items = [{ ...meal.meal_items[0]!, position: 1, name: "Milk", portion_label: null, amount: 200, basis_unit: "ml" }, ...meal.meal_items];
    expect(groupDays(["2026-12-23"], [meal], [], [], clockIn(NEW_YORK), "mi")[0]!.meals).toEqual([
      {
        type: "breakfast",
        time: "08:15",
        items: [
          { name: "Oatmeal", portion: "1 bowl", kcal: 168, protein_g: 6, carbs_g: 28.8, fat_g: 3.6 },
          { name: "Milk", portion: "200 ml", kcal: 168, protein_g: 6, carbs_g: 28.8, fat_g: 3.6 },
        ],
      },
    ]);
  });

  it("groups a workout's sets into exercises in the order done, on the day it started", () => {
    const row: WorkoutRow = {
      started_at: "2026-12-24T04:40:00Z",
      ended_at: "2026-12-24T05:25:50Z",
      name: "Push day",
      workout_sets: [
        setRow(2, 0, "Bench press", { reps: 5, weight: 165 }),
        setRow(1, 0, "Dips", { reps: 10 }, "bodyweight"),
        setRow(0, 1, "Bench press", { reps: 6, weight: 155 }),
        setRow(0, 0, "Bench press", { reps: 8, weight: 155 }),
      ],
    };
    expect(groupDays(["2026-12-23"], [], [row], [], clockIn(NEW_YORK), "mi")[0]!.workouts).toEqual([
      {
        name: "Push day",
        time: "23:40",
        minutes: 45,
        cardioOnly: false,
        exercises: [
          { name: "Bench press", sets: "2 sets: 8 x 155 lb, 6 x 155 lb" },
          { name: "Dips", sets: "1 set: 10 reps" },
          { name: "Bench press", sets: "1 set: 5 x 165 lb" },
        ],
      },
    ]);
  });

  it("names an unnamed workout as the app does, and knows a workout of only cardio", () => {
    const at = { started_at: "2026-12-23T15:00:00Z", ended_at: "2026-12-23T15:30:00Z", name: null };
    const lift: WorkoutRow = { ...at, workout_sets: [setRow(0, 0, "Bench press", { reps: 8, weight: 155 })] };
    const run: WorkoutRow = { ...at, workout_sets: [setRow(0, 0, "Treadmill", { seconds: 1680 }, "cardio")] };
    const empty: WorkoutRow = { ...at, workout_sets: [] };
    const { workouts } = groupDays(["2026-12-23"], [], [lift, run, empty], [], clockIn(NEW_YORK), "mi")[0]!;
    expect(workouts.map((w) => [w.name, w.cardioOnly])).toEqual([["Chest", false], ["Chest", true], ["Workout", false]]);
  });
});

const runRow = (started_at: string, overrides: Partial<RunRow> = {}): RunRow => ({
  started_at,
  distance_m: 8207.65,
  seconds: 2540,
  kind: "easy",
  effort: 7,
  avg_hr: 152,
  splits: [{ meters: 1609.34, seconds: 532 }],
  split_unit: "mi",
  edited: ["kind"],
  ...overrides,
});

describe("runs", () => {
  it("are on the day they started, in time order, in the person's unit", () => {
    // 11:50 pm on the 23rd in New York, and that morning.
    const rows = [runRow("2026-12-24T04:50:00Z"), runRow("2026-12-23T12:00:00Z", { effort: null, avg_hr: null, splits: [], split_unit: null })];
    const [day, next] = groupDays(["2026-12-23", "2026-12-24"], [], [], rows, clockIn(NEW_YORK), "km");
    expect(day!.runs).toEqual([
      { time: "07:00", meters: 8207.65, seconds: 2540, unit: "km", kind: "easy", effort: null, avg_hr: null, splits: [], split_unit: null },
      { time: "23:50", meters: 8207.65, seconds: 2540, unit: "km", kind: "easy", effort: 7, avg_hr: 152, splits: [{ meters: 1609.34, seconds: 532 }], split_unit: "mi" },
    ]);
    expect(next!.runs).toEqual([]);
  });

  it("have a kind only when the person chose it: it is easy until then", () => {
    const [day] = groupDays(["2026-12-23"], [], [], [runRow("2026-12-23T12:00:00Z", { edited: ["distance_m"] })], clockIn(NEW_YORK), "mi");
    expect(day!.runs[0]!.kind).toBeNull();
  });

  it("are read with the units from the settings", async () => {
    const now = new Date("2026-12-24T02:15:00Z");
    const db = database({ runs: [runRow("2026-12-23T12:00:00Z")], profiles: [{ units: "metric" }] });
    const facts = await loadFacts(db.user, NEW_YORK, now);
    expect(facts.days.at(-1)!.runs).toMatchObject([{ time: "07:00", unit: "km" }]);
    expect(db.sent("runs")[0]!.searchParams.getAll("started_at")).toEqual(["gte.2026-12-15T00:00:00Z", "lt.2026-12-25T00:00:00Z"]);
    expect(db.sent("profiles")[0]!.searchParams.get("id")).toBe("eq.user-1");
    const miles = await loadFacts(database({ runs: [runRow("2026-12-23T12:00:00Z")] }).user, NEW_YORK, now);
    expect(miles.days.at(-1)!.runs[0]!.unit).toBe("mi");
  });
});

describe("withAnswers", () => {
  it("joins the two halves of a day asked about on two days, and leaves other days alone", () => {
    const day = (key: string) => ({ day: key, meals: [], workouts: [], runs: [] });
    const rows = [
      { day: "2026-12-22", food_answer: "nothing_to_add" as const, training_answer: null },
      { day: "2026-12-22", food_answer: null, training_answer: "not_this_time" as const },
      { day: "2026-12-23", food_answer: null, training_answer: null },
    ];
    expect(withAnswers([day("2026-12-22"), day("2026-12-23")], rows)).toEqual([
      { ...day("2026-12-22"), said: { food: "nothing_to_add", training: "not_this_time" } },
      day("2026-12-23"),
    ]);
  });
});

describe("setsText", () => {
  it.each([
    ["weights", "weight_reps", [set({ reps: 8, weight: 155 }), set({ reps: 8, weight: 155 }), set({ reps: 6, weight: 155 })], "3 sets: 8 x 155 lb, 8 x 155 lb, 6 x 155 lb"],
    ["kilograms and halves", "weight_reps", [set({ reps: 5, weight: 62.5, weight_unit: "kg" })], "1 set: 5 x 62.5 kg"],
    ["warm-ups", "weight_reps", [set({ reps: 10, weight: 95, is_warmup: true }), set({ reps: 8, weight: 155 })], "1 set: 8 x 155 lb; warm-up: 10 x 95 lb"],
    ["only a warm-up", "weight_reps", [set({ reps: 10, weight: 95, is_warmup: true })], "warm-up: 10 x 95 lb"],
    ["bodyweight", "bodyweight", [set({ reps: 10 }), set({ reps: 10 }), set({ reps: 8 })], "3 sets: 10, 10, 8 reps"],
    ["one rep", "bodyweight", [set({ reps: 1 })], "1 set: 1 rep"],
    ["added weight on some", "bodyweight", [set({ reps: 10 }), set({ reps: 6, weight: 25 })], "2 sets: 10 reps, 6 x 25 lb"],
    ["holds", "hold", [set({ seconds: 45 }), set({ seconds: 30 })], "2 sets: 45, 30 seconds"],
    ["cardio with distance", "cardio", [set({ seconds: 1680, distance: 3 })], "1 set: 3 mi in 28 min"],
    ["cardio without distance", "cardio", [set({ seconds: 90 })], "1 set: 1.5 min"],
    ["cardio without time", "cardio", [set({ distance: 5, distance_unit: "km" })], "1 set: 5 km"],
    ["a set with nothing in it", "weight_reps", [set()], "1 set: not noted"],
  ] as const)("writes %s", (_, kind, sets, text) => {
    expect(setsText(kind, [...sets])).toBe(text);
  });
});

const targetRow = (effective_from: string, kcal: number) => ({ effective_from, kcal, protein_g: 160, carbs_g: 230, fat_g: 70, sex: "male" });

describe("loadFacts", () => {
  // 9:15 pm on Wednesday in New York; already Thursday on a server in UTC.
  const now = new Date("2026-12-24T02:15:00Z");

  it("covers today and the seven days before in the user's time zone, with today's targets", async () => {
    const db = database({
      daily_targets: [targetRow("2026-12-24", 9999), targetRow("2026-12-20", 2350), targetRow("2026-12-01", 2000)],
      meal_logs: [mealRow("2026-12-24T01:00:00Z", "Dinner"), mealRow("2026-12-17T04:59:00Z", "Late on the 16th"), mealRow("2026-12-17T05:00:00Z", "First")],
      training_plan_changes: [{ date: "2026-12-23", session_key: "push", moved_to: null }],
    });
    const facts = await loadFacts(db.user, NEW_YORK, now);

    expect(facts).toMatchObject({ today: "2026-12-23", weekday: "Wednesday", time: "21:15" });
    expect(facts.targets).toEqual({ kcal: 2350, protein_g: 160, carbs_g: 230, fat_g: 70, sex: "male" });
    expect(facts.plan).toEqual({ versions: [], changes: [{ date: "2026-12-23", session_key: "push", moved_to: null }], races: [] });
    expect(facts.days.map((d) => d.day)).toEqual([
      "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23",
    ]);
    expect(facts.days[0]!.meals[0]!.items[0]!.name).toBe("Late on the 16th");
    expect(facts.days[1]!.meals[0]!.items[0]!.name).toBe("First");
    expect(facts.days[7]!.meals[0]!.items[0]!.name).toBe("Dinner");
  });

  it("reads a day more on each side, so no time zone loses a meal", async () => {
    const db = database({});
    await loadFacts(db.user, NEW_YORK, now);
    expect(db.sent("meal_logs")[0]!.searchParams.getAll("eaten_at")).toEqual(["gte.2026-12-15T00:00:00Z", "lt.2026-12-25T00:00:00Z"]);
    expect(db.sent("workouts")[0]!.searchParams.getAll("started_at")).toEqual(["gte.2026-12-15T00:00:00Z", "lt.2026-12-25T00:00:00Z"]);
  });

  it("has no targets before the first are set", async () => {
    expect((await loadFacts(database({}).user, NEW_YORK, now)).targets).toBeNull();
  });

  it("fails when the database does", async () => {
    await expect(loadFacts(database({}, 500).user, NEW_YORK, now)).rejects.toMatchObject({ name: "DbError", code: "57014" });
  });
});

describe("coachTools", () => {
  const facts: Pick<CoachFacts, "plan" | "targets" | "today"> = { plan: { versions: [], changes: [] }, targets: null, today: "2026-12-23" };

  it("get_day reads one day of the user's log", async () => {
    const db = database({ meal_logs: [mealRow("2026-12-02T04:30:00Z", "Late soup")] });
    const text = await coachTools(db.user, NEW_YORK, facts).get_day("2026-12-01");
    expect(text).toContain("Tuesday 2026-12-01");
    expect(text).toContain("Late soup, 1 bowl");
  });

  it("get_day looks up to six days ahead, for the plan", async () => {
    const db = database({});
    const tools = coachTools(db.user, NEW_YORK, facts);
    expect(await tools.get_day("2026-12-29")).toContain("Planned training");
    expect(await tools.get_day("2026-12-30")).toBe("The latest day that can be looked up is 2026-12-29.");
  });

  it.each(["2026-02-30", "2026-13-01", "yesterday", "2026-1-5", ""])("get_day answers in words for %j, which is not a day", async (day) => {
    const db = database({});
    expect(await coachTools(db.user, NEW_YORK, facts).get_day(day)).toBe("That is not a real day. Write days as YYYY-MM-DD, such as 2026-12-23.");
    expect(db.requests).toEqual([]);
  });

  it("get_range reads up to 31 days, today included", async () => {
    const db = database({ meal_logs: [mealRow("2026-11-23T15:00:00Z")] });
    const text = await coachTools(db.user, NEW_YORK, facts).get_range("2026-11-23", "2026-12-23");
    expect(text).toContain("2026-11-23 | Eaten: 168 kcal");
    expect(text).toContain("2026-12-23 (today, so far)");
  });

  it.each([
    ["2026-11-22", "2026-12-23", "At most 31 days can be looked up at once."],
    ["2026-12-20", "2026-12-24", "The last day must not be after today, 2026-12-23."],
    ["2026-12-20", "2026-12-19", "The first day must not be after the last day."],
    ["2026-12-32", "2026-12-23", "That is not a real day. Write days as YYYY-MM-DD, such as 2026-12-23."],
  ])("get_range from %s to %s answers in words", async (from, to, text) => {
    const db = database({});
    expect(await coachTools(db.user, NEW_YORK, facts).get_range(from, to)).toBe(text);
    expect(db.requests).toEqual([]);
  });
});
