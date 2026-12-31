import type { CoachTools } from "@hh/ai";
import {
  addDaysToKey,
  COACH_LIMITS,
  countMuscles,
  daySummary,
  ExerciseSchema,
  FOOD_ANSWERS,
  isCoachRange,
  RACE_PLAN_COLUMNS,
  rangeSummary,
  RUN_KINDS,
  SexSchema,
  targetForDay,
  toTrainingPlan,
  TRAINING_ANSWERS,
  TRAINING_PLAN_COLUMNS,
  workoutDisplayName,
  type CoachDay,
  type CoachFacts,
  type CoachMeal,
  type CoachRun,
  type CoachWorkout,
  type DistanceUnit,
  type ExerciseKind,
  type SetValues,
  type TrainingPlan,
} from "@hh/shared";
import { z } from "zod";
import type { AuthedUser } from "@/lib/auth";
import { DbError } from "@/lib/db-error";

/** Days before today in every request. */
const DAYS_BEFORE = 7;
/** Days after today `get_day` can look up, for the plan. */
const DAYS_AHEAD = 6;

const MealRowSchema = z.object({
  eaten_at: z.string(),
  meal_type: z.string(),
  meal_items: z.array(
    z.object({
      position: z.number(),
      name: z.string(),
      amount: z.number(),
      basis_unit: z.enum(["g", "ml"]),
      portion_label: z.string().nullable(),
      kcal: z.number(),
      protein_g: z.number(),
      carbs_g: z.number(),
      fat_g: z.number(),
    }),
  ),
});
export type MealRow = z.infer<typeof MealRowSchema>;
const MEAL_COLUMNS =
  "eaten_at, meal_type, meal_items(position, name, amount, basis_unit, portion_label, kcal, protein_g, carbs_g, fat_g)";

const WorkoutRowSchema = z.object({
  started_at: z.string(),
  ended_at: z.string(),
  name: z.string().nullable(),
  workout_sets: z.array(
    z.object({
      exercise_position: z.number(),
      set_position: z.number(),
      is_warmup: z.boolean(),
      reps: z.number().nullable(),
      weight: z.number().nullable(),
      weight_unit: z.enum(["lb", "kg"]),
      seconds: z.number().nullable(),
      distance: z.number().nullable(),
      distance_unit: z.enum(["mi", "km"]),
      exercises: ExerciseSchema.pick({ name: true, kind: true, main_muscle: true, secondary_muscles: true }),
    }),
  ),
});
export type WorkoutRow = z.infer<typeof WorkoutRowSchema>;
const WORKOUT_COLUMNS =
  "started_at, ended_at, name, workout_sets(exercise_position, set_position, is_warmup, reps, weight, weight_unit, seconds, distance, distance_unit, exercises(name, kind, main_muscle, secondary_muscles))";

const RunRowSchema = z.object({
  started_at: z.string(),
  distance_m: z.number(),
  seconds: z.number(),
  kind: z.enum(RUN_KINDS),
  effort: z.number().nullable(),
  avg_hr: z.number().nullable(),
  splits: z.array(z.object({ meters: z.number(), seconds: z.number() })),
  split_unit: z.enum(["mi", "km"]).nullable(),
  edited: z.array(z.string()),
});
export type RunRow = z.infer<typeof RunRowSchema>;
const RUN_COLUMNS = "started_at, distance_m, seconds, kind, effort, avg_hr, splits, split_unit, edited";

const UnitsRowSchema = z.object({ units: z.enum(["imperial", "metric"]) });

const TargetRowSchema = z.object({
  effective_from: z.string(),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  sex: SexSchema,
});

/** "2026-12-23", "Wednesday", "14:15" */
type LocalTime = { day: string; weekday: string; time: string };
export type Clock = (at: Date) => LocalTime;

/** Tells the local day and time in an IANA time zone, clock changes included. */
export function clockIn(timeZone: string): Clock {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return (at) => {
    const parts = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, value]));
    return { day: `${parts.year}-${parts.month}-${parts.day}`, weekday: parts.weekday!, time: `${parts.hour}:${parts.minute}` };
  };
}

const twoDecimals = (n: number): number => Math.round(n * 100) / 100;

/** One set on its own: "8 x 155 lb", "10 reps", "45 seconds", "3 mi in 28 min". */
function setText(kind: ExerciseKind, set: SetValues): string {
  const { reps, weight, seconds, distance } = set;
  if (kind === "hold" || kind === "cardio") {
    const time = seconds === null ? null : kind === "hold" ? `${seconds} seconds` : `${Math.round(seconds / 6) / 10} min`;
    const far = distance ? `${twoDecimals(distance)} ${set.distance_unit}` : null;
    return (far && time ? `${far} in ${time}` : (far ?? time)) ?? "not noted";
  }
  const load = weight ? `${twoDecimals(weight)} ${set.weight_unit}` : null;
  if (reps === null) return load ?? "not noted";
  return load ? `${reps} x ${load}` : `${reps} ${reps === 1 ? "rep" : "reps"}`;
}

/** Sets in a row, with a unit they all share said once: "10, 10, 8 reps", "45, 30 seconds". */
function listSets(kind: ExerciseKind, sets: SetValues[]): string {
  const texts = sets.map((set) => setText(kind, set));
  for (const unit of [" reps", " seconds"]) {
    if (texts.every((text) => /^\d/.test(text) && text.endsWith(unit))) {
      return `${texts.map((text) => text.slice(0, -unit.length)).join(", ")}${unit}`;
    }
  }
  return texts.join(", ");
}

/** An exercise's sets, ready to read. Warm-ups are not counted, as everywhere in the app, and listed apart. */
export function setsText(kind: ExerciseKind, sets: SetValues[]): string {
  const working = sets.filter((set) => !set.is_warmup);
  const warmups = sets.filter((set) => set.is_warmup);
  return [
    ...(working.length > 0 ? [`${working.length} ${working.length === 1 ? "set" : "sets"}: ${listSets(kind, working)}`] : []),
    ...(warmups.length > 0 ? [`warm-up: ${listSets(kind, warmups)}`] : []),
  ].join("; ");
}

const toMeal = (row: MealRow, time: string): CoachMeal => ({
  type: row.meal_type,
  time,
  items: [...row.meal_items]
    .sort((a, b) => a.position - b.position)
    .map(({ name, amount, basis_unit, portion_label, kcal, protein_g, carbs_g, fat_g }) => ({
      name,
      portion: portion_label ?? `${amount} ${basis_unit}`,
      kcal,
      protein_g,
      carbs_g,
      fat_g,
    })),
});

function toWorkout(row: WorkoutRow, time: string): CoachWorkout {
  const byExercise = new Map<number, WorkoutRow["workout_sets"]>();
  const sets = [...row.workout_sets].sort((a, b) => a.exercise_position - b.exercise_position || a.set_position - b.set_position);
  for (const set of sets) byExercise.set(set.exercise_position, [...(byExercise.get(set.exercise_position) ?? []), set]);
  const counted = sets.map(({ is_warmup, exercises }) => ({ is_warmup, ...exercises }));
  return {
    name: workoutDisplayName(row.name, countMuscles(counted)),
    time,
    minutes: Math.max(0, Math.floor((Date.parse(row.ended_at) - Date.parse(row.started_at)) / 60_000)),
    exercises: [...byExercise.values()].map((own) => {
      const { name, kind } = own[0]!.exercises;
      return { name, sets: setsText(kind, own) };
    }),
    cardioOnly: sets.length > 0 && sets.every((set) => set.exercises.kind === "cardio"),
  };
}

const toRun = ({ started_at: _at, distance_m, kind, edited, ...row }: RunRow, time: string, unit: DistanceUnit): CoachRun => ({
  ...row,
  time,
  meters: distance_m,
  unit,
  kind: edited.includes("kind") ? kind : null,
});

/**
 * Puts meals, workouts and runs on the user's local days, in time order. Days with nothing are kept; rows on other
 * days are left out. `unit` is the one the user reads distances in.
 */
export function groupDays(
  days: string[],
  meals: MealRow[],
  workouts: WorkoutRow[],
  runs: RunRow[],
  clock: Clock,
  unit: DistanceUnit,
): CoachDay[] {
  const grouped = new Map(days.map((day): [string, CoachDay] => [day, { day, meals: [], workouts: [], runs: [] }]));
  const byTime = <T>(rows: T[], at: (row: T) => string) => [...rows].sort((a, b) => Date.parse(at(a)) - Date.parse(at(b)));
  for (const row of byTime(meals, (meal) => meal.eaten_at)) {
    const { day, time } = clock(new Date(row.eaten_at));
    grouped.get(day)?.meals.push(toMeal(row, time));
  }
  for (const row of byTime(workouts, (workout) => workout.started_at)) {
    const { day, time } = clock(new Date(row.started_at));
    grouped.get(day)?.workouts.push(toWorkout(row, time));
  }
  for (const row of byTime(runs, (run) => run.started_at)) {
    const { day, time } = clock(new Date(row.started_at));
    grouped.get(day)?.runs.push(toRun(row, time, unit));
  }
  return [...grouped.values()];
}

const CheckInAnswersSchema = z.object({ day: z.string(), food_answer: z.enum(FOOD_ANSWERS).nullable(), training_answer: z.enum(TRAINING_ANSWERS).nullable() });

/** Adds what they answered when asked about a day. Food and training can have been asked about on two days. */
export function withAnswers(days: CoachDay[], rows: z.infer<typeof CheckInAnswersSchema>[]): CoachDay[] {
  return days.map((day) => {
    const about = rows.filter((row) => row.day === day.day);
    const food = about.find((row) => row.food_answer)?.food_answer ?? null;
    const training = about.find((row) => row.training_answer)?.training_answer ?? null;
    return food || training ? { ...day, said: { food, training } } : day;
  });
}

/** Every local day from `first` to `last`, with what was logged on it. */
async function loadDays({ supabase, userId }: AuthedUser, clock: Clock, first: string, last: string): Promise<CoachDay[]> {
  // Local days start up to 14 hours before or 12 after UTC's, so read a day more on each side; groupDays drops the extra.
  const from = `${addDaysToKey(first, -1)}T00:00:00Z`;
  const to = `${addDaysToKey(last, 2)}T00:00:00Z`;
  const [meals, workouts, runs, checkIns, settings] = await Promise.all([
    supabase.from("meal_logs").select(MEAL_COLUMNS).gte("eaten_at", from).lt("eaten_at", to),
    supabase.from("workouts").select(WORKOUT_COLUMNS).gte("started_at", from).lt("started_at", to),
    supabase.from("runs").select(RUN_COLUMNS).gte("started_at", from).lt("started_at", to),
    supabase.from("check_ins").select("day, food_answer, training_answer").gte("day", first).lte("day", last),
    supabase.from("profiles").select("units").eq("id", userId),
  ]);
  if (meals.error) throw new DbError(meals.error);
  if (workouts.error) throw new DbError(workouts.error);
  if (runs.error) throw new DbError(runs.error);
  if (checkIns.error) throw new DbError(checkIns.error);
  if (settings.error) throw new DbError(settings.error);

  const days: string[] = [];
  for (let day = first; day <= last; day = addDaysToKey(day, 1)) days.push(day);
  const [units] = UnitsRowSchema.array().parse(settings.data);
  const grouped = groupDays(
    days,
    MealRowSchema.array().parse(meals.data),
    WorkoutRowSchema.array().parse(workouts.data),
    RunRowSchema.array().parse(runs.data),
    clock,
    units?.units === "metric" ? "km" : "mi",
  );
  return withAnswers(grouped, CheckInAnswersSchema.array().parse(checkIns.data));
}

async function loadTargets({ supabase }: AuthedUser, today: string): Promise<CoachFacts["targets"]> {
  const { data, error } = await supabase.from("daily_targets").select("effective_from, kcal, protein_g, carbs_g, fat_g, sex");
  if (error) throw new DbError(error);
  const row = targetForDay(TargetRowSchema.array().parse(data), today);
  if (!row) return null;
  const { kcal, protein_g, carbs_g, fat_g, sex } = row;
  return { kcal, protein_g, carbs_g, fat_g, sex };
}

async function loadPlan({ supabase }: AuthedUser): Promise<TrainingPlan> {
  const [versions, changes, races] = await Promise.all([
    supabase.from("training_plans").select(TRAINING_PLAN_COLUMNS),
    supabase.from("training_plan_changes").select("date, session_key, moved_to"),
    supabase.from("race_plans").select(RACE_PLAN_COLUMNS),
  ]);
  if (versions.error) throw new DbError(versions.error);
  if (changes.error) throw new DbError(changes.error);
  if (races.error) throw new DbError(races.error);
  return toTrainingPlan(versions.data, changes.data, races.data);
}

/** What the coach knows when it answers at `now`, read as the user. */
export async function loadFacts(user: AuthedUser, timeZone: string, now: Date): Promise<CoachFacts> {
  const clock = clockIn(timeZone);
  const { day: today, weekday, time } = clock(now);
  const [targets, plan, days] = await Promise.all([
    loadTargets(user, today),
    loadPlan(user),
    loadDays(user, clock, addDaysToKey(today, -DAYS_BEFORE), today),
  ]);
  return { today, weekday, time, targets, plan, days };
}

const isRealDay = (day: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(day) && addDaysToKey(day, 0) === day;

/** The coach's two look-ups, read as the user. A day out of range is answered in words, for the model to read. */
export function coachTools(user: AuthedUser, timeZone: string, facts: Pick<CoachFacts, "plan" | "targets" | "today">): CoachTools {
  const { today } = facts;
  const clock = clockIn(timeZone);
  const notADay = `That is not a real day. Write days as YYYY-MM-DD, such as ${today}.`;
  return {
    async get_day(day) {
      if (!isRealDay(day)) return notADay;
      const latest = addDaysToKey(today, DAYS_AHEAD);
      if (day > latest) return `The latest day that can be looked up is ${latest}.`;
      const [found] = await loadDays(user, clock, day, day);
      return daySummary(found!, facts);
    },
    async get_range(from, to) {
      if (!isRealDay(from) || !isRealDay(to)) return notADay;
      if (from > to) return "The first day must not be after the last day.";
      if (to > today) return `The last day must not be after today, ${today}.`;
      if (!isCoachRange(from, to)) return `At most ${COACH_LIMITS.rangeDays} days can be looked up at once.`;
      return rangeSummary(await loadDays(user, clock, from, to), facts);
    },
  };
}
