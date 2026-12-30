import { bestSets, EXERCISE_KINDS, type BestSet, type ExerciseKind, type ExerciseWorkout } from '@hh/shared';
import { z } from 'zod';

import { dayKey } from '@/lib/day';
import { allRows } from '@/lib/pages';
import { supabase } from '@/lib/supabase';
import { workoutsBetween } from '@/lib/workouts';

/** Best sets and an exercise's history look back twelve months, so they agree. */
const yearAgo = (now: Date): Date => new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());

/** Under ['workouts'], so saving or deleting a workout refreshes it. */
export const recordsQuery = {
  queryKey: ['workouts', 'records'] as const,
  queryFn: async (): Promise<BestSet[]> => {
    const now = new Date();
    return bestSets(await workoutsBetween(yearAgo(now), now));
  },
};

const ExerciseRowSchema = z.object({ name: z.string(), kind: z.enum(EXERCISE_KINDS) });

const WorkoutRowSchema = z.object({
  id: z.string(),
  started_at: z.string(),
  workout_sets: z.array(
    z.object({
      exercise_position: z.number(),
      set_position: z.number(),
      is_warmup: z.boolean(),
      reps: z.number().nullable(),
      weight: z.number().nullable(),
      weight_unit: z.enum(['lb', 'kg']),
      seconds: z.number().nullable(),
      distance: z.number().nullable(),
      distance_unit: z.enum(['mi', 'km']),
    }),
  ),
});

export type ExerciseHistory = {
  name: string;
  kind: ExerciseKind;
  /** Newest first, each with the sets of this exercise in the order they were done. */
  workouts: ExerciseWorkout[];
};

/** Every workout with an exercise in the last twelve months, or null when there is no such exercise. */
async function exerciseHistory(id: string): Promise<ExerciseHistory | null> {
  // A link can open the screen without an id, or with anything in its place.
  if (!z.guid().safeParse(id).success) return null;
  const from = yearAgo(new Date()).toISOString();
  const [exercise, rows] = await Promise.all([
    supabase.from('exercises').select('name, kind').eq('id', id).maybeSingle(),
    // "!inner" leaves out the workouts without it, and the filter leaves out their other sets.
    allRows((first, last) =>
      supabase
        .from('workouts')
        .select(
          'id, started_at, workout_sets!inner(exercise_position, set_position, is_warmup, reps, weight, weight_unit, seconds, distance, distance_unit)',
        )
        .eq('workout_sets.exercise_id', id)
        .gte('started_at', from)
        .order('started_at', { ascending: false })
        .order('id')
        .range(first, last),
    ),
  ]);
  if (exercise.error) throw new Error(exercise.error.message);
  if (!exercise.data) return null;
  return {
    ...ExerciseRowSchema.parse(exercise.data),
    workouts: z.array(WorkoutRowSchema).parse(rows).map(({ id: workoutId, started_at, workout_sets }) => ({
      id: workoutId,
      started_at,
      day: dayKey(new Date(started_at)),
      sets: workout_sets
        .sort((a, b) => a.exercise_position - b.exercise_position || a.set_position - b.set_position)
        .map(({ exercise_position: _exercise, set_position: _set, ...values }) => values),
    })),
  };
}

export const exerciseHistoryQuery = (id: string) => ({ queryKey: ['workouts', 'exercise', id], queryFn: () => exerciseHistory(id) });
