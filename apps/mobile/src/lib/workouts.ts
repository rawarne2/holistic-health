import {
  ExerciseSchema,
  savedWorkoutByCapture,
  type CountedSet,
  type Exercise,
  type LoggedSet,
  type SaveWorkoutExercise,
  type SavedWorkoutExercise,
  type SessionExercise,
} from '@hh/shared';
import { z } from 'zod';

import { DbError } from '@/lib/meals';
import { supabase } from '@/lib/supabase';

const SetValuesSchema = z.object({
  is_warmup: z.boolean(),
  reps: z.number().nullable(),
  weight: z.number().nullable(),
  weight_unit: z.enum(['lb', 'kg']),
  seconds: z.number().nullable(),
  distance: z.number().nullable(),
  distance_unit: z.enum(['mi', 'km']),
  logged_at: z.string(),
});

/** One row of `last_sets`. */
const LastSetRowSchema = SetValuesSchema.extend({
  exercise_id: z.string(),
  set_position: z.number(),
});

/** One row of `muscle_sets`, which is all that is needed to count sets per muscle. */
const MuscleSetRowSchema = z.object({
  is_warmup: z.boolean(),
  main_muscle: ExerciseSchema.shape.main_muscle,
  secondary_muscles: ExerciseSchema.shape.secondary_muscles,
});

const WorkoutRowSchema = z.object({
  id: z.string(),
  started_at: z.string(),
  ended_at: z.string(),
  name: z.string().nullable(),
  workout_sets: z.array(
    SetValuesSchema.extend({
      id: z.string(),
      exercise_position: z.number(),
      set_position: z.number(),
      exercises: ExerciseSchema.omit({ is_mine: true }).extend({ owner_id: z.string().nullable() }),
    }),
  ),
});

export type LoggedWorkout = {
  id: string;
  started_at: string;
  ended_at: string;
  name: string | null;
  exercises: { exercise: Exercise; sets: LoggedSet[] }[];
};

const WORKOUT_COLUMNS =
  'id, started_at, ended_at, name, workout_sets(id, exercise_position, set_position, is_warmup, reps, weight, weight_unit, seconds, distance, distance_unit, logged_at, exercises(id, owner_id, name, kind, equipment, body_part, main_muscle, secondary_muscles))';

/** Groups a workout's sets into its exercises, in the order they were done, each with its sets in order. */
function toLoggedWorkout(row: z.infer<typeof WorkoutRowSchema>): LoggedWorkout {
  const sets = [...row.workout_sets].sort(
    (a, b) => a.exercise_position - b.exercise_position || a.set_position - b.set_position,
  );
  const exercises: LoggedWorkout['exercises'] = [];
  let currentPosition: number | null = null;
  for (const { id, exercise_position, set_position: _setPosition, exercises: raw, ...values } of sets) {
    if (exercise_position !== currentPosition) {
      const { owner_id, ...rest } = raw;
      exercises.push({ exercise: { ...rest, is_mine: owner_id !== null }, sets: [] });
      currentPosition = exercise_position;
    }
    exercises[exercises.length - 1].sets.push({ ...values, key: id });
  }
  return { id: row.id, started_at: row.started_at, ended_at: row.ended_at, name: row.name, exercises };
}

/** Creates a workout, or rewrites the workout `workoutId` when editing. Returns the workout's id. */
export async function saveWorkout(input: {
  workoutId: string | null;
  startedAt: Date;
  endedAt: Date;
  name: string | null;
  exercises: SaveWorkoutExercise[];
}): Promise<string> {
  const { data, error } = await supabase.rpc('save_workout', {
    p_workout_id: input.workoutId,
    p_started_at: input.startedAt.toISOString(),
    p_ended_at: input.endedAt.toISOString(),
    p_name: input.name,
    p_exercises: input.exercises,
  });
  if (error) throw new DbError(error.message, error.code);
  return z.string().parse(data);
}

/**
 * The sets from your most recent workout with each exercise, other than `excludeWorkout`.
 * An exercise you have never done has no entry.
 */
export async function lastSets(exerciseIds: string[], excludeWorkout?: string): Promise<Map<string, LoggedSet[]>> {
  const result = new Map<string, LoggedSet[]>();
  if (exerciseIds.length === 0) return result;
  const { data, error } = await supabase.rpc('last_sets', {
    exercise_ids: exerciseIds,
    exclude_workout: excludeWorkout ?? null,
  });
  if (error) throw new DbError(error.message, error.code);
  const rows = LastSetRowSchema.array()
    .parse(data)
    .sort((a, b) => a.set_position - b.set_position);
  for (const { exercise_id, set_position, ...values } of rows) {
    const sets = result.get(exercise_id) ?? [];
    sets.push({ ...values, key: `${exercise_id}-${set_position}` });
    result.set(exercise_id, sets);
  }
  return result;
}

/** The workouts that started in [from, to), earliest first. */
export async function workoutsBetween(from: Date, to: Date): Promise<LoggedWorkout[]> {
  const { data, error } = await supabase
    .from('workouts')
    .select(WORKOUT_COLUMNS)
    .gte('started_at', from.toISOString())
    .lt('started_at', to.toISOString())
    .order('started_at')
    .order('exercise_position', { referencedTable: 'workout_sets' })
    .order('set_position', { referencedTable: 'workout_sets' });
  if (error) throw new DbError(error.message, error.code);
  return WorkoutRowSchema.array().parse(data).map(toLoggedWorkout);
}

/** One workout, or null when it is gone. */
export async function workoutById(id: string): Promise<LoggedWorkout | null> {
  const { data, error } = await supabase.from('workouts').select(WORKOUT_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw new DbError(error.message, error.code);
  if (!data) return null;
  return toLoggedWorkout(WorkoutRowSchema.parse(data));
}

/** Your most recent workouts, newest first. */
export async function recentWorkouts(limit = 20): Promise<LoggedWorkout[]> {
  const { data, error } = await supabase
    .from('workouts')
    .select(WORKOUT_COLUMNS)
    .order('started_at', { ascending: false })
    .order('exercise_position', { referencedTable: 'workout_sets' })
    .order('set_position', { referencedTable: 'workout_sets' })
    .limit(limit);
  if (error) throw new DbError(error.message, error.code);
  return WorkoutRowSchema.array().parse(data).map(toLoggedWorkout);
}

export async function deleteWorkout(id: string): Promise<void> {
  const { error } = await supabase.from('workouts').delete().eq('id', id);
  if (error) throw new DbError(error.message, error.code);
}

/** Every set of the workouts that started in [from, to), with its exercise's muscles, for counting sets per muscle. */
export async function muscleSets(from: Date, to: Date): Promise<CountedSet[]> {
  const { data, error } = await supabase.rpc('muscle_sets', {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });
  if (error) throw new DbError(error.message, error.code);
  return MuscleSetRowSchema.array().parse(data);
}

/**
 * After a workout is saved, records on each capture it came from which workout it led to and which of
 * the workout's exercises came from that capture, to measure accuracy later. `exercises` are the session's
 * exercises as they were saved. Each capture is updated on its own, and failures are only logged:
 * the workout is already saved.
 */
export async function recordWorkoutCaptures(workoutId: string, exercises: SessionExercise[]): Promise<void> {
  if (!exercises.some((exercise) => exercise.captureId !== null)) return;
  try {
    const { data, error: readError } = await supabase
      .from('workouts')
      .select(WORKOUT_COLUMNS)
      .eq('id', workoutId)
      .single();
    if (readError) throw new Error(readError.message);
    const saved: SavedWorkoutExercise[] = toLoggedWorkout(WorkoutRowSchema.parse(data)).exercises.map(
      ({ exercise, sets }) => ({
        exercise_id: exercise.id,
        name: exercise.name,
        sets: sets.map(({ key: _key, ...rest }) => rest),
      }),
    );

    const savedAt = new Date().toISOString();
    await Promise.all(
      savedWorkoutByCapture(exercises, saved).map(async ({ captureId, exercises: own }) => {
        const { error } = await supabase
          .from('captures')
          .update({ workout_id: workoutId, saved: own, saved_at: savedAt })
          .eq('id', captureId);
        if (error) console.warn('Could not record what was saved for a workout capture', error.message);
      }),
    );
  } catch (error) {
    console.warn('Could not record what was saved for a workout capture', error instanceof Error ? error.message : error);
  }
}
