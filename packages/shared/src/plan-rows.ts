import { z } from "zod";

import { ExerciseSchema } from "./exercise";
import { emptyWeek, SESSION_KINDS, type PlanExercise, type PlanSession, type TrainingPlan } from "./plan";
import type { RacePlan } from "./race-plan";
import { RUN_KINDS } from "./runs";

const EXERCISE_COLUMNS =
  "position, sets, reps_min, reps_max, exercises(id, owner_id, name, kind, equipment, body_part, main_muscle, secondary_muscles)";

/** What to select from `training_plans` for `toTrainingPlan`. */
export const TRAINING_PLAN_COLUMNS = `effective_from, training_plan_sessions(weekday, position, session_key, kind, name, distance, distance_unit, training_plan_exercises(${EXERCISE_COLUMNS}))` as const;

/**
 * What to select from `race_plans`. A plan has at most 420 sessions; the API's limit of 1,000 rows counts plans,
 * not the rows nested in them.
 */
export const RACE_PLAN_COLUMNS = `id, name, race_date, race_m, starts_on, ends_on, ended_on, race_plan_sessions(date, position, session_key, kind, name, distance, distance_unit, run_kind, minutes, effort_low, effort_high, steps, reason, note, start_time, lighter, race_plan_exercises(${EXERCISE_COLUMNS}))` as const;

const ExerciseRowsSchema = z.array(
  z.object({
    position: z.number(),
    sets: z.number(),
    reps_min: z.number().nullable(),
    reps_max: z.number().nullable(),
    exercises: ExerciseSchema.omit({ is_mine: true }).extend({ owner_id: z.string().nullable() }),
  }),
);

/** What a session of either kind of plan has. */
const SessionRowSchema = z.object({
  position: z.number(),
  session_key: z.string(),
  kind: z.enum(SESSION_KINDS),
  name: z.string(),
  distance: z.number().nullable(),
  distance_unit: z.enum(["mi", "km"]),
});

const VersionRowSchema = z.object({
  /** The local day this version starts on, "YYYY-MM-DD". */
  effective_from: z.string(),
  training_plan_sessions: z.array(
    SessionRowSchema.extend({ weekday: z.number().int().min(1).max(7), training_plan_exercises: ExerciseRowsSchema }),
  ),
});

const ExtrasSchema = z.object({
  run_kind: z.enum(RUN_KINDS).nullable(),
  minutes: z.number().nullable(),
  effort_low: z.number().nullable(),
  effort_high: z.number().nullable(),
  steps: z.string().nullable(),
  reason: z.string().nullable(),
  note: z.string().nullable(),
  start_time: z.string().nullable(),
  lighter: z.boolean(),
});

const RaceRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  race_date: z.string().nullable(),
  race_m: z.number().nullable(),
  starts_on: z.string(),
  ends_on: z.string(),
  ended_on: z.string().nullable(),
  race_plan_sessions: z.array(
    SessionRowSchema.extend({ date: z.string(), race_plan_exercises: ExerciseRowsSchema }).extend(ExtrasSchema.shape),
  ),
});

const ChangeRowSchema = z.object({ date: z.string(), session_key: z.string(), moved_to: z.string().nullable() });

const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;

const toExercises = (rows: z.infer<typeof ExerciseRowsSchema>): PlanExercise[] =>
  [...rows].sort(byPosition).map(({ sets, reps_min, reps_max, exercises: { owner_id, ...exercise } }) => ({
    exercise: { ...exercise, is_mine: owner_id !== null },
    sets,
    reps_min,
    reps_max,
  }));

const toSession = (row: z.infer<typeof SessionRowSchema>, exercises: PlanExercise[]): PlanSession => {
  const { session_key, kind, name, distance, distance_unit } = row;
  return { key: session_key, kind, name, distance, distance_unit, exercises };
};

function toRacePlan({ race_plan_sessions, ...race }: z.infer<typeof RaceRowSchema>): RacePlan {
  const days: RacePlan["days"] = {};
  for (const saved of [...race_plan_sessions].sort(byPosition)) {
    const session = { ...toSession(saved, toExercises(saved.race_plan_exercises)), extras: ExtrasSchema.parse(saved) };
    (days[saved.date] ??= []).push(session);
  }
  return { ...race, days };
}

/** The plan from its database rows. Nested rows come in no promised order, so everything is put in order here. */
export function toTrainingPlan(versionRows: unknown, changeRows: unknown, raceRows: unknown): TrainingPlan {
  const versions = VersionRowSchema.array()
    .parse(versionRows)
    .map((row) => {
      const days = emptyWeek();
      for (const saved of [...row.training_plan_sessions].sort(byPosition)) {
        days[saved.weekday - 1]!.push(toSession(saved, toExercises(saved.training_plan_exercises)));
      }
      return { effective_from: row.effective_from, days };
    })
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return { versions, changes: ChangeRowSchema.array().parse(changeRows), races: RaceRowSchema.array().parse(raceRows).map(toRacePlan) };
}
