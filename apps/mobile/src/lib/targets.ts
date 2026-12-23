import { ActivitySchema, GoalSchema, SexSchema } from '@hh/shared';
import { z } from 'zod';

import { signedInUserId } from '@/lib/foods';
import { supabase } from '@/lib/supabase';

const DailyTargetsSchema = z.object({
  /** The local day these targets start on, "YYYY-MM-DD". */
  effective_from: z.string(),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  /** You changed a calculated number by hand. */
  is_custom: z.boolean(),
  sex: SexSchema,
  /** "YYYY-MM-DD" */
  birth_date: z.string(),
  height_cm: z.number(),
  weight_kg: z.number(),
  activity: ActivitySchema,
  goal: GoalSchema,
  weekly_lb: z.number(),
});

/** One saved set of targets: the numbers, and the answers they came from. */
export type DailyTargets = z.infer<typeof DailyTargetsSchema>;

const TARGET_COLUMNS =
  'effective_from, kcal, protein_g, carbs_g, fat_g, is_custom, sex, birth_date, height_cm, weight_kg, activity, goal, weekly_lb';

/** Every set of targets you have saved, newest first. `targetForDay` picks the one a day uses. */
async function savedTargets(): Promise<DailyTargets[]> {
  const { data, error } = await supabase
    .from('daily_targets')
    .select(TARGET_COLUMNS)
    .order('effective_from', { ascending: false });
  if (error) throw new Error(error.message);
  return DailyTargetsSchema.array().parse(data);
}

export const targetsQuery = { queryKey: ['targets'] as ['targets'], queryFn: savedTargets };

/**
 * Saves targets from `row.effective_from` on, replacing any already saved for that day or a later one.
 * A later one comes from saving further east, where it was already tomorrow, and would take over again.
 */
export async function saveTargets(row: DailyTargets): Promise<void> {
  const userId = await signedInUserId();
  // Nothing in the database moves updated_at, so send it.
  const { error } = await supabase
    .from('daily_targets')
    .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'user_id,effective_from' });
  if (error) throw new Error(error.message);

  const { error: laterError } = await supabase
    .from('daily_targets')
    .delete()
    .eq('user_id', userId)
    .gt('effective_from', row.effective_from);
  if (laterError) throw new Error(laterError.message);
}

/** Deletes every set of targets you have saved, so every day goes back to plain totals. */
export async function removeTargets(): Promise<void> {
  const userId = await signedInUserId();
  const { error } = await supabase.from('daily_targets').delete().eq('user_id', userId);
  if (error) throw new Error(error.message);
}

const UnitsSchema = z.enum(['imperial', 'metric']);
export type Units = z.infer<typeof UnitsSchema>;

async function savedUnits(): Promise<Units> {
  const userId = await signedInUserId();
  const { data, error } = await supabase.from('profiles').select('units').eq('id', userId).single();
  if (error) throw new Error(error.message);
  return UnitsSchema.parse(data.units);
}

export const unitsQuery = { queryKey: ['units'] as ['units'], queryFn: savedUnits };

export async function saveUnits(units: Units): Promise<void> {
  const userId = await signedInUserId();
  const { error } = await supabase.from('profiles').update({ units }).eq('id', userId);
  if (error) throw new Error(error.message);
}
