import type { FoodMicronutrients } from '@hh/shared';
import { z } from 'zod';

import type { Meal } from '@/lib/meals';
import { supabase } from '@/lib/supabase';

const FoodSchema = z.object({
  id: z.string(),
  basis_unit: z.enum(['g', 'ml']),
  fiber_g_per_100: z.number().nullable(),
  sat_fat_g_per_100: z.number().nullable(),
  sodium_mg_per_100: z.number().nullable(),
});
const NutrientsSchema = z.object({ food_id: z.string(), per_100: z.record(z.string(), z.number()) });

/** What the API, or Postgres itself, answers when a table is not in the database (yet). */
const NO_TABLE = ['PGRST205', '42P01'];

/** What the shared database and your own foods say about each of `ids`. Without the table, only what `foods` holds. */
async function foodNutrients(ids: string[]): Promise<FoodMicronutrients[]> {
  if (ids.length === 0) return [];
  const [foods, nutrients] = await Promise.all([
    supabase.from('foods').select('id, basis_unit, fiber_g_per_100, sat_fat_g_per_100, sodium_mg_per_100').in('id', ids),
    supabase.from('food_nutrients').select('food_id, per_100').in('food_id', ids),
  ]);
  if (foods.error) throw new Error(foods.error.message);
  if (nutrients.error && !NO_TABLE.includes(nutrients.error.code)) throw new Error(nutrients.error.message);
  const per100 = new Map(NutrientsSchema.array().parse(nutrients.data ?? []).map((row) => [row.food_id, row.per_100]));
  return FoodSchema.array()
    .parse(foods.data)
    .map((food) => ({ ...food, per_100: per100.get(food.id) ?? null }));
}

/**
 * The foods of these meals with their vitamins and minerals. A day is worked out from what the foods say now, times
 * the amount logged, unlike its calories, which are copied into the meal. Under ['foods'], so editing a food refreshes it.
 */
export function foodNutrientsQuery(meals: readonly Meal[]) {
  const ids = [...new Set(meals.flatMap((meal) => meal.meal_items.map((item) => item.food_id)))].filter((id) => id !== null).sort();
  return { queryKey: ['foods', 'nutrients', ids], queryFn: () => foodNutrients(ids), staleTime: 5 * 60_000 };
}

/** Whether there are vitamins and minerals to show: at least one food has them. */
export const hasNutrients = (foods: readonly FoodMicronutrients[] | undefined): boolean =>
  foods?.some(({ per_100 }) => per_100 !== null) ?? false;
