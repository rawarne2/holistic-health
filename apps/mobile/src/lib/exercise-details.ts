import { ExerciseSchema, type MuscleId } from '@hh/shared';
import { z } from 'zod';

import { supabase } from '@/lib/supabase';

const DetailsRowSchema = ExerciseSchema.pick({ name: true, equipment: true, main_muscle: true, secondary_muscles: true }).extend({
  owner_id: z.string().nullable(),
  instruction_steps: z.array(z.string()),
});

export type ExerciseDetails = {
  name: string;
  /** Yours rather than the library's. Yours have no steps. */
  isMine: boolean;
  equipment: string | null;
  main: MuscleId | null;
  secondary: MuscleId[];
  steps: string[];
};

/** What the library knows about one exercise, or null when there is no such exercise. */
async function exerciseDetails(id: string): Promise<ExerciseDetails | null> {
  // A link can open the screen without an id, or with anything in its place.
  if (!z.guid().safeParse(id).success) return null;
  const { data, error } = await supabase
    .from('exercises')
    .select('owner_id, name, equipment, main_muscle, secondary_muscles, instruction_steps')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = DetailsRowSchema.parse(data);
  return {
    name: row.name,
    isMine: row.owner_id !== null,
    equipment: row.equipment,
    main: row.main_muscle,
    secondary: row.secondary_muscles,
    steps: row.instruction_steps,
  };
}

export const exerciseDetailsQuery = (id: string) => ({ queryKey: ['exercises', 'details', id], queryFn: () => exerciseDetails(id) });
