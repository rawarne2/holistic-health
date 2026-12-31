import {
  addDaysToKey,
  sumNutrients,
  targetForDay,
  type ReviewDay,
  type TargetAnswers,
  type TargetSuggestion,
} from '@hh/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';

import { dayFromKey, dayKey, dayRange } from '@/lib/day';
import { loggedForPlan } from '@/lib/plan-logic';
import { inQuietHours } from '@/lib/quiet-hours';
import { supabase } from '@/lib/supabase';
import type { DailyTargets } from '@/lib/targets';
import { runsBetween } from '@/lib/runs';
import { workoutsBetween } from '@/lib/workouts';

const MealSchema = z.object({
  eaten_at: z.string(),
  meal_items: z.array(z.object({ kcal: z.number(), protein_g: z.number(), carbs_g: z.number(), fat_g: z.number() })),
});

export type LoggedWeek = Omit<ReviewDay, 'target'>[];

/** What was logged on the seven days from `start`, a Monday, in the phone's local time. */
async function loggedWeek(start: string): Promise<LoggedWeek> {
  const from = new Date(dayRange(dayFromKey(start)).start);
  const to = new Date(dayRange(dayFromKey(addDaysToKey(start, 6))).end);
  const [meals, workouts, runs] = await Promise.all([
    supabase
      .from('meal_logs')
      .select('eaten_at, meal_items(kcal, protein_g, carbs_g, fat_g)')
      .gte('eaten_at', from.toISOString())
      .lt('eaten_at', to.toISOString()),
    workoutsBetween(from, to),
    runsBetween(from, to),
  ]);
  if (meals.error) throw new Error(meals.error.message);
  const eaten = z.array(MealSchema).parse(meals.data);

  return Array.from({ length: 7 }, (_, i) => {
    const day = addDaysToKey(start, i);
    const items = eaten.filter((meal) => dayKey(new Date(meal.eaten_at)) === day).flatMap((meal) => meal.meal_items);
    return {
      day,
      eaten: items.length > 0 ? sumNutrients(items) : null,
      workouts: workouts
        .filter((workout) => dayKey(new Date(workout.started_at)) === day)
        .map((workout) => ({
          ...loggedForPlan(workout),
          minutes: Math.max(0, Math.floor((Date.parse(workout.ended_at) - Date.parse(workout.started_at)) / 60_000)),
        })),
      runs: runs.filter((run) => dayKey(new Date(run.started_at)) === day).map((run) => ({ meters: run.distance_m, seconds: run.seconds })),
    };
  });
}

/** Under ['meals'], so logging or deleting food refreshes it; the screen refreshes it on focus for workouts. */
export const weekQuery = (start: string) => ({ queryKey: ['meals', 'week', start], queryFn: () => loggedWeek(start) });

/** Each day with the targets that applied to it. */
export const withTargets = (week: LoggedWeek, targets: DailyTargets[]): ReviewDay[] =>
  week.map((day) => ({ ...day, target: targetForDay(targets, day.day) }));

/** What a set of targets was worked out from. */
export const answersOf = (targets: DailyTargets): TargetAnswers => ({
  sex: targets.sex,
  birthDate: targets.birth_date,
  heightCm: targets.height_cm,
  weightKg: targets.weight_kg,
  activity: targets.activity,
  goal: targets.goal,
  weeklyLb: targets.weekly_lb,
});

const DecisionSchema = z.enum(['approved', 'not_now']);
export type Decision = z.infer<typeof DecisionSchema>;
type SuggestionState = { decision: Decision | null; quiet: boolean };

/** Whether this week's suggestion was decided already, and whether to keep quiet. */
export const suggestionQuery = (start: string) => ({
  queryKey: ['target-suggestion', start],
  queryFn: async (): Promise<SuggestionState> => {
    const [saved, quiet] = await Promise.all([
      supabase.from('target_suggestions').select('decision').eq('week_start', start).maybeSingle(),
      inQuietHours(),
    ]);
    if (saved.error) throw new Error(saved.error.message);
    return { decision: saved.data ? DecisionSchema.parse(saved.data.decision) : null, quiet };
  },
});

/**
 * Remembers what you decided and, when approved, saves the new targets from today on, in one step. Sent twice, it
 * changes nothing the second time. Returns the decision that stands.
 */
export async function decideSuggestion(start: string, { kind, after }: TargetSuggestion, approve: boolean): Promise<Decision> {
  const { data, error } = await supabase.rpc('decide_target_suggestion', {
    p_week_start: start,
    p_today: dayKey(new Date()),
    p_kind: kind,
    p_approve: approve,
    p_kcal: after.kcal,
    p_protein_g: after.protein_g,
    p_carbs_g: after.carbs_g,
  });
  if (error) throw new Error(error.message);
  return DecisionSchema.parse(data);
}

const SEEN_KEY = 'review-seen:v1';
/** The newest week whose review was opened on this phone. */
export const reviewSeenQuery = { queryKey: ['review-seen'] as ['review-seen'], queryFn: () => AsyncStorage.getItem(SEEN_KEY) };
export const saveReviewSeen = (start: string) => AsyncStorage.setItem(SEEN_KEY, start);
