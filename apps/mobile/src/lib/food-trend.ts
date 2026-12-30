import { addDaysToKey, FOOD_TREND, sumNutrients, targetForDay, type FoodDay, type Nutrients } from '@hh/shared';
import { z } from 'zod';

import { dayFromKey, dayKey, dayRange } from '@/lib/day';
import { allRows } from '@/lib/pages';
import { supabase } from '@/lib/supabase';
import type { DailyTargets } from '@/lib/targets';

const MealSchema = z.object({
  eaten_at: z.string(),
  meal_items: z.array(z.object({ kcal: z.number(), protein_g: z.number(), carbs_g: z.number(), fat_g: z.number() })),
});

export type EatenDay = Omit<FoodDay, 'target'>;

/** What was eaten on every day of the weeks that end with the one from `newest`, a Monday, in the phone's local time. */
async function eatenDays(newest: string): Promise<EatenDay[]> {
  const first = addDaysToKey(newest, -7 * (FOOD_TREND.weeks - 1));
  const { start } = dayRange(dayFromKey(first));
  const { end } = dayRange(dayFromKey(addDaysToKey(newest, 6)));
  const rows = await allRows((from, to) =>
    supabase
      .from('meal_logs')
      .select('eaten_at, meal_items(kcal, protein_g, carbs_g, fat_g)')
      .gte('eaten_at', start)
      .lt('eaten_at', end)
      .order('eaten_at')
      .order('id')
      .range(from, to),
  );

  const byDay = new Map<string, Nutrients[]>();
  for (const { eaten_at, meal_items } of z.array(MealSchema).parse(rows)) {
    const day = dayKey(new Date(eaten_at));
    byDay.set(day, [...(byDay.get(day) ?? []), ...meal_items]);
  }
  return Array.from({ length: FOOD_TREND.weeks * 7 }, (_, i) => {
    const day = addDaysToKey(first, i);
    const items = byDay.get(day) ?? [];
    return { day, eaten: items.length > 0 ? sumNutrients(items) : null };
  });
}

/** Under ['meals'], so logging, changing or deleting food refreshes it; otherwise one visit does not ask again. */
export const eatenDaysQuery = (newest: string) => ({
  queryKey: ['meals', 'food-trend', newest],
  queryFn: () => eatenDays(newest),
  staleTime: 5 * 60_000,
});

/** Each day with the targets that applied to it. */
export const withDayTargets = (days: EatenDay[], targets: DailyTargets[]): FoodDay[] =>
  days.map((day) => ({ ...day, target: targetForDay(targets, day.day) }));
