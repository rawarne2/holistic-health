import type { WeightEntry } from '@hh/shared';
import { z } from 'zod';

import { signedInUserId } from '@/lib/foods';
import { supabase } from '@/lib/supabase';

const WeightRowSchema = z.object({ day: z.string(), weight_kg: z.number() });

/** The most rows the API returns at once: almost three years of a weight every day. Older ones are not shown. */
const MOST_ROWS = 1000;

/** Every weight you have logged, newest first. */
async function savedWeights(): Promise<WeightEntry[]> {
  const { data, error } = await supabase
    .from('body_weights')
    .select('day, weight_kg')
    .order('day', { ascending: false })
    .limit(MOST_ROWS);
  if (error) throw new Error(error.message);
  return WeightRowSchema.array().parse(data);
}

export const weightsQuery = { queryKey: ['body-weights'] as ['body-weights'], queryFn: savedWeights };

/** Saves the weight of one day, replacing any already there. */
export async function saveWeight({ day, weight_kg }: WeightEntry): Promise<void> {
  // Nothing in the database moves updated_at, so send it.
  const { error } = await supabase
    .from('body_weights')
    .upsert({ day, weight_kg, updated_at: new Date().toISOString() }, { onConflict: 'user_id,day' });
  if (error) throw new Error(error.message);
}

export async function deleteWeight(day: string): Promise<void> {
  const { error } = await supabase.from('body_weights').delete().eq('user_id', await signedInUserId()).eq('day', day);
  if (error) throw new Error(error.message);
}
