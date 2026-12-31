import { supabase } from '@/lib/supabase';

/** When the earliest meal, workout or run in your log happened, or null when it is empty. */
export async function firstEntryAt(): Promise<string | null> {
  const [meal, workout, run] = await Promise.all([
    supabase.from('meal_logs').select('eaten_at').order('eaten_at').limit(1).maybeSingle(),
    supabase.from('workouts').select('started_at').order('started_at').limit(1).maybeSingle(),
    supabase.from('runs').select('started_at').order('started_at').limit(1).maybeSingle(),
  ]);
  if (meal.error) throw new Error(meal.error.message);
  if (workout.error) throw new Error(workout.error.message);
  if (run.error) throw new Error(run.error.message);
  const times: string[] = [meal.data?.eaten_at, workout.data?.started_at, run.data?.started_at].filter(Boolean);
  return times.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}
