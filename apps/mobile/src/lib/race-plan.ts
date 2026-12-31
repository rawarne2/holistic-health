import type { PlanSession, RacePlan } from '@hh/shared';
import { z } from 'zod';

import { uuidFrom } from '@/lib/coach-logic';
import { supabase } from '@/lib/supabase';

/** A new session's key. Within a date it has to be the only one. */
export const newSessionKey = (): string => uuidFrom(crypto.getRandomValues(new Uint8Array(16)));

/** The sessions of one date, as the database functions take them. */
export const toDatedRows = (date: string, sessions: PlanSession[]) =>
  sessions.map(({ extras, exercises, ...session }) => ({
    date,
    ...session,
    ...extras,
    exercises: exercises.map(({ exercise, ...planned }) => ({ exercise_id: exercise.id, ...planned })),
  }));

export type NewRacePlan = Pick<RacePlan, 'name' | 'race_date' | 'race_m' | 'starts_on' | 'ends_on' | 'days'>;

/** Starts a dated plan with all its days, in one step. Returns its id. */
export async function startRacePlan({ days, ...plan }: NewRacePlan): Promise<string> {
  const { data, error } = await supabase.rpc('start_race_plan', {
    p_plan: plan,
    p_sessions: Object.entries(days).flatMap(([date, sessions]) => toDatedRows(date, sessions)),
  });
  if (error) throw new Error(error.message);
  return z.string().parse(data);
}

/** Replaces one day of a dated plan. The database refuses a past day. */
export async function saveRacePlanDay(planId: string, date: string, sessions: PlanSession[]): Promise<void> {
  const { error } = await supabase.rpc('save_race_plan_day', { p_plan_id: planId, p_date: date, p_sessions: toDatedRows(date, sessions) });
  if (error) throw new Error(error.message);
}

/** Ends a dated plan: from `on` the weekly plan applies again. Earlier days keep what was planned. */
export async function endRacePlan(planId: string, on: string): Promise<void> {
  const { error } = await supabase.rpc('end_race_plan', { p_plan_id: planId, p_on: on });
  if (error) throw new Error(error.message);
}
