import { MealTypeSchema, nutrientsFor, type Food, type MealType } from '@hh/shared';
import { z } from 'zod';

import { dayRange } from '@/lib/day';
import { supabase } from '@/lib/supabase';

const MealItemSchema = z.object({
  id: z.string(),
  position: z.number(),
  name: z.string(),
  detail: z.string().nullable(),
  brand: z.string().nullable(),
  amount: z.number(),
  basis_unit: z.enum(['g', 'ml']),
  portion_label: z.string().nullable(),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  numbers_from: z.enum(['database', 'label', 'estimate']),
});

const MealSchema = z.object({
  id: z.string(),
  eaten_at: z.string(),
  meal_type: MealTypeSchema,
  meal_items: z.array(MealItemSchema),
});

export type Meal = z.infer<typeof MealSchema>;
export type MealItem = z.infer<typeof MealItemSchema>;

export type MealItemInput = { food: Food; amount: number; portionLabel: string };

/** Saves a meal. Each item's name and numbers are copied from its food at this moment. */
export async function logMeal(input: { mealType: MealType; items: MealItemInput[]; eatenAt?: Date }): Promise<void> {
  const { data: meal, error } = await supabase
    .from('meal_logs')
    .insert({ meal_type: input.mealType, eaten_at: (input.eatenAt ?? new Date()).toISOString() })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  const rows = input.items.map(({ food, amount, portionLabel }, position) => ({
    meal_log_id: meal.id,
    food_id: food.id,
    position,
    name: food.name,
    detail: food.detail,
    brand: food.brand,
    amount,
    basis_unit: food.basis_unit,
    portion_label: portionLabel,
    ...nutrientsFor(food, amount),
    // Your own foods carry numbers you took from a label; shared foods come from the database.
    numbers_from: food.source === 'label' || food.source === 'manual' ? 'label' : 'database',
  }));
  const { error: itemsError } = await supabase.from('meal_items').insert(rows);
  if (itemsError) {
    // Don't leave an empty meal behind.
    await supabase.from('meal_logs').delete().eq('id', meal.id);
    throw new Error(itemsError.message);
  }
}

/** The meals eaten on the local calendar day containing `date`, earliest first. */
export async function mealsForDay(date: Date): Promise<Meal[]> {
  const { start, end } = dayRange(date);
  const { data, error } = await supabase
    .from('meal_logs')
    .select(
      'id, eaten_at, meal_type, meal_items(id, position, name, detail, brand, amount, basis_unit, portion_label, kcal, protein_g, carbs_g, fat_g, numbers_from)',
    )
    .gte('eaten_at', start)
    .lt('eaten_at', end)
    .order('eaten_at');
  if (error) throw new Error(error.message);
  return MealSchema.array()
    .parse(data)
    .map((meal) => ({ ...meal, meal_items: [...meal.meal_items].sort((a, b) => a.position - b.position) }));
}

export async function deleteMeal(id: string): Promise<void> {
  const { error } = await supabase.from('meal_logs').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
