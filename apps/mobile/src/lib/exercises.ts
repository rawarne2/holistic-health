import { ExerciseSchema, normalizeMuscles, type Exercise, type PendingExercise } from '@hh/shared';
import { z } from 'zod';

import { DbError } from '@/lib/meals';
import { supabase } from '@/lib/supabase';

const LibraryExerciseSchema = ExerciseSchema.extend({
  times_done: z.number(),
  last_done_at: z.string().nullable(),
});

/** An exercise from search or recents, with how often and when you last did it. */
export type LibraryExercise = z.infer<typeof LibraryExerciseSchema>;

/**
 * Exercises matching what was typed: yours first, then ones you have done, then the library.
 * `equipment` narrows them to those library values; with it, an empty query browses that equipment.
 */
export async function searchExercises(query: string, equipment: string[] | null = null): Promise<LibraryExercise[]> {
  if (query.trim() === '' && !equipment) return [];
  const { data, error } = await supabase.rpc('search_exercises', { query, equipment_in: equipment });
  if (error) throw new DbError(error.message, error.code);
  return LibraryExerciseSchema.array().parse(data);
}

/** Your own exercises and ones you have done, most recently done first. */
export async function recentExercises(): Promise<LibraryExercise[]> {
  const { data, error } = await supabase.rpc('recent_exercises');
  if (error) throw new DbError(error.message, error.code);
  return LibraryExerciseSchema.array().parse(data);
}

/** Creates an exercise that belongs to the signed-in user. */
export async function createExercise(input: PendingExercise): Promise<Exercise> {
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) throw new Error('Please sign in again.');

  // A group and a detailed muscle of that group must not be stored together.
  const { main, secondary } = normalizeMuscles(input.main_muscle, input.secondary_muscles);

  const { data, error } = await supabase
    .from('exercises')
    .insert({
      owner_id: userId,
      source: 'user',
      name: input.name.trim(),
      kind: input.kind,
      main_muscle: main,
      secondary_muscles: secondary,
    })
    .select('id')
    .single();
  if (error) throw new DbError(error.message, error.code);

  return {
    id: z.object({ id: z.string() }).parse(data).id,
    name: input.name.trim(),
    kind: input.kind,
    equipment: null,
    body_part: null,
    main_muscle: main,
    secondary_muscles: secondary,
    is_mine: true,
  };
}
