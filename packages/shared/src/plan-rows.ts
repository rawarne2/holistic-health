import { z } from "zod";

import { ExerciseSchema } from "./exercise";
import { emptyWeek, SESSION_KINDS, type TrainingPlan } from "./plan";

/** What to select from `training_plans` for `toTrainingPlan`. */
export const TRAINING_PLAN_COLUMNS =
  "effective_from, training_plan_sessions(weekday, position, session_key, kind, name, distance, distance_unit, training_plan_exercises(position, sets, reps_min, reps_max, exercises(id, owner_id, name, kind, equipment, body_part, main_muscle, secondary_muscles)))";

const VersionRowSchema = z.object({
  /** The local day this version starts on, "YYYY-MM-DD". */
  effective_from: z.string(),
  training_plan_sessions: z.array(
    z.object({
      weekday: z.number().int().min(1).max(7),
      position: z.number(),
      session_key: z.string(),
      kind: z.enum(SESSION_KINDS),
      name: z.string(),
      distance: z.number().nullable(),
      distance_unit: z.enum(["mi", "km"]),
      training_plan_exercises: z.array(
        z.object({
          position: z.number(),
          sets: z.number(),
          reps_min: z.number().nullable(),
          reps_max: z.number().nullable(),
          exercises: ExerciseSchema.omit({ is_mine: true }).extend({ owner_id: z.string().nullable() }),
        }),
      ),
    }),
  ),
});

const ChangeRowSchema = z.object({ date: z.string(), session_key: z.string(), moved_to: z.string().nullable() });

const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;

/** The plan from its database rows. Nested rows come in no promised order, so everything is put in order here. */
export function toTrainingPlan(versionRows: unknown, changeRows: unknown): TrainingPlan {
  const versions = VersionRowSchema.array()
    .parse(versionRows)
    .map((row) => {
      const days = emptyWeek();
      for (const saved of [...row.training_plan_sessions].sort(byPosition)) {
        const { weekday, session_key, kind, name, distance, distance_unit } = saved;
        const exercises = [...saved.training_plan_exercises]
          .sort(byPosition)
          .map(({ sets, reps_min, reps_max, exercises: { owner_id, ...exercise } }) => ({
            exercise: { ...exercise, is_mine: owner_id !== null },
            sets,
            reps_min,
            reps_max,
          }));
        days[weekday - 1]!.push({ key: session_key, kind, name, distance, distance_unit, exercises });
      }
      return { effective_from: row.effective_from, days };
    })
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return { versions, changes: ChangeRowSchema.array().parse(changeRows) };
}
