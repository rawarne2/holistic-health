import { addDaysToKey, FOOD_ANSWERS, runForPlan, TRAINING_ANSWERS, type CheckInRow, type FoodAnswer, type LoggedDay, type TrainingAnswer } from '@hh/shared';
import { z } from 'zod';

import { addDays, dayKey, dayRange } from '@/lib/day';
import { signedInUserId } from '@/lib/foods';
import { loggedForPlan } from '@/lib/plan-logic';
import { inQuietHours } from '@/lib/quiet-hours';
import { runsBetween } from '@/lib/runs';
import { supabase } from '@/lib/supabase';
import { workoutsBetween } from '@/lib/workouts';

const CheckInRowSchema: z.ZodType<CheckInRow> = z.object({
  asked_on: z.string(),
  day: z.string(),
  asks_food: z.boolean(),
  asks_training: z.boolean(),
  food_answer: z.enum(FOOD_ANSWERS).nullable(),
  training_answer: z.enum(TRAINING_ANSWERS).nullable(),
  dismissed_at: z.string().nullable(),
});
const COLUMNS = 'asked_on, day, asks_food, asks_training, food_answer, training_answer, dismissed_at';

/** Whether check-ins are on. */
export const checkInsOnQuery = {
  queryKey: ['check-ins-on'] as ['check-ins-on'],
  queryFn: async (): Promise<boolean> => {
    const { data, error } = await supabase.from('profiles').select('check_ins_on').eq('id', await signedInUserId()).single();
    if (error) throw new Error(error.message);
    return z.boolean().parse(data.check_ins_on);
  },
};

export async function saveCheckInsOn(on: boolean): Promise<boolean> {
  const { error } = await supabase.from('profiles').update({ check_ins_on: on }).eq('id', await signedInUserId());
  if (error) throw new Error(error.message);
  return on;
}

/** Days of the log the rules look at: yesterday, and the seven days before it. */
const DAYS_BACK = 8;

type CheckInState = { days: LoggedDay[]; rows: CheckInRow[]; quiet: boolean };

/** Everything the check-in rules need for `today`, "YYYY-MM-DD", in the phone's local time. */
async function checkInState(today: string, now: Date): Promise<CheckInState> {
  const from = new Date(dayRange(addDays(now, -DAYS_BACK)).start);
  const to = new Date(dayRange(now).end);
  const [meals, workouts, runs, rows, quiet] = await Promise.all([
    supabase.from('meal_logs').select('eaten_at').gte('eaten_at', from.toISOString()).lt('eaten_at', to.toISOString()),
    workoutsBetween(from, to),
    runsBetween(from, to),
    supabase.from('check_ins').select(COLUMNS).gte('day', addDaysToKey(today, -1)).lte('day', today),
    inQuietHours(now),
  ]);
  if (meals.error) throw new Error(meals.error.message);
  if (rows.error) throw new Error(rows.error.message);

  const days = new Map<string, LoggedDay>();
  const on = (at: Date): LoggedDay => {
    const day = dayKey(at);
    const found = days.get(day) ?? { day, mealHours: [], workouts: [] };
    days.set(day, found);
    return found;
  };
  for (const { eaten_at } of z.array(z.object({ eaten_at: z.string() })).parse(meals.data)) {
    const at = new Date(eaten_at);
    on(at).mealHours.push(at.getHours());
  }
  for (const workout of workouts) on(new Date(workout.started_at)).workouts.push(loggedForPlan(workout));
  for (const run of runs) on(new Date(run.started_at)).workouts.push(runForPlan(run.distance_m));
  return { days: [...days.values()], rows: z.array(CheckInRowSchema).parse(rows.data), quiet };
}

/**
 * Under ['meals'], so logging or deleting a meal refreshes it; the card itself looks again after workouts, runs and answers.
 */
export const checkInQuery = (today: string) => ({
  queryKey: ['meals', 'check-in', today],
  queryFn: () => checkInState(today, new Date()),
});

const UNIQUE_VIOLATION = '23505';

/** Remembers a question before it is shown. False when today already has one, asked on another phone. */
export async function saveCheckIn(row: Pick<CheckInRow, 'asked_on' | 'day' | 'asks_food' | 'asks_training'>): Promise<boolean> {
  const { error } = await supabase.from('check_ins').insert(row);
  if (error?.code === UNIQUE_VIOLATION) return false;
  if (error) throw new Error(error.message);
  return true;
}

export type CheckInAnswer = { food_answer: FoodAnswer } | { training_answer: TrainingAnswer } | { dismissed_at: string };

/** Keeps one answer to today's question. Nothing else changes: not the plan, not the targets. */
export async function answerCheckIn(askedOn: string, answer: CheckInAnswer): Promise<void> {
  const { error } = await supabase.from('check_ins').update(answer).eq('user_id', await signedInUserId()).eq('asked_on', askedOn);
  if (error) throw new Error(error.message);
}
