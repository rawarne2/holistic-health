import type { PlanChange, PlanVersion, TrainingPlan } from '@hh/shared';

import { signedInUserId } from '@/lib/foods';
import { toSessionRows, toTrainingPlan } from '@/lib/plan-logic';
import { supabase } from '@/lib/supabase';

export { loggedForPlan } from '@/lib/plan-logic';

const VERSION_COLUMNS =
  'effective_from, training_plan_sessions(weekday, position, session_key, kind, name, distance, distance_unit, training_plan_exercises(position, sets, reps_min, reps_max, exercises(id, owner_id, name, kind, equipment, body_part, main_muscle, secondary_muscles)))';

/** Every version of your week, newest first, and every one-off change. `sessionsForDay` picks what a day shows. */
async function savedPlan(): Promise<TrainingPlan> {
  const [versions, changes] = await Promise.all([
    supabase.from('training_plans').select(VERSION_COLUMNS).order('effective_from', { ascending: false }),
    supabase.from('training_plan_changes').select('date, session_key, moved_to').order('date', { ascending: false }),
  ]);
  if (versions.error) throw new Error(versions.error.message);
  if (changes.error) throw new Error(changes.error.message);
  return toTrainingPlan(versions.data, changes.data);
}

export const planQuery = { queryKey: ['plan'] as ['plan'], queryFn: savedPlan };

/** Saves a whole week from `version.effective_from` on, replacing any version already saved for that day or a later one. */
export async function savePlan(version: PlanVersion): Promise<void> {
  const { error } = await supabase.rpc('save_training_plan', {
    p_effective_from: version.effective_from,
    p_sessions: toSessionRows(version.days),
  });
  if (error) throw new Error(error.message);
}

/** Moves or skips one session for one week, replacing any earlier change to it. */
export async function savePlanChange(change: PlanChange): Promise<void> {
  const { error } = await supabase.from('training_plan_changes').upsert(change, { onConflict: 'user_id,date,session_key' });
  if (error) throw new Error(error.message);
}

/** Removes a move or skip: the session is back on the day the plan has it. */
export async function removePlanChange(date: string, sessionKey: string): Promise<void> {
  const userId = await signedInUserId();
  const { error } = await supabase
    .from('training_plan_changes')
    .delete()
    .eq('user_id', userId)
    .eq('date', date)
    .eq('session_key', sessionKey);
  if (error) throw new Error(error.message);
}
