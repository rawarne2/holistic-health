import type { ExtraPer100, Food, MicronutrientAmounts, Per100, StoredCookedKind } from '@hh/shared';
import { z } from 'zod';

import { FOOD_COLUMNS, foodFromRow, removeLabelPhoto, signedInUserId } from '@/lib/foods';
import { allRows } from '@/lib/pages';
import { supabase } from '@/lib/supabase';

/** What the food form saves: what the food is, its serving, and its nutrients per 100 g or ml. */
export type FoodValues = Per100 &
  ExtraPer100 & {
    name: string;
    detail: string | null;
    brand: string | null;
    basis_unit: 'g' | 'ml';
    serving_label: string;
    serving_amount: number;
    cooked_kind: StoredCookedKind;
    /** Empty when none are known. */
    micronutrients: MicronutrientAmounts;
  };

export type NewFood = FoodValues & { source: 'manual' | 'label'; barcode?: string | null };

/** What the API answers when a function is not in the database (yet). */
const NO_FUNCTION = 'PGRST202';
/** What save_food raises when the food is not one of yours, or no longer there. */
const NOT_FOUND = 'P0002';
const GONE = 'This food is no longer in your foods.';

/** The food as the lists and the portion sheet use it. */
const asFood = (id: string, values: FoodValues, kept: Pick<Food, 'source' | 'label_photo_path' | 'times_logged' | 'last_logged_at'>): Food => ({
  id,
  name: values.name,
  detail: values.detail,
  brand: values.brand,
  basis_unit: values.basis_unit,
  kcal_per_100: values.kcal_per_100,
  protein_g_per_100: values.protein_g_per_100,
  carbs_g_per_100: values.carbs_g_per_100,
  fat_g_per_100: values.fat_g_per_100,
  serving_label: values.serving_label,
  serving_amount: values.serving_amount,
  cooked_kind: values.cooked_kind,
  is_mine: true,
  source: kept.source,
  label_photo_path: kept.label_photo_path,
  times_logged: kept.times_logged,
  last_logged_at: kept.last_logged_at,
});

/**
 * Creates a food of your own. All of it is saved or none, so trying again after a refusal does not make a second one.
 * Only when the answer is lost on the way does it: the food is there, and can be deleted in Your foods.
 * `nutrientsKept` is false when only its vitamins and minerals could not be saved, so the screen can say so.
 */
export async function createFood(input: NewFood): Promise<{ food: Food; nutrientsKept: boolean }> {
  const userId = await signedInUserId();
  const { micronutrients, ...food } = input;
  const created = (id: string) => asFood(id, input, { source: input.source, label_photo_path: null, times_logged: 0, last_logged_at: null });

  const { data, error } = await supabase.rpc('save_food', { p_food_id: null, p_food: food, p_micronutrients: micronutrients });
  if (!error) return { food: created(z.string().parse(data)), nutrientsKept: true };
  if (error.code !== NO_FUNCTION) throw new Error(error.message);

  // The database does not have save_food yet: one table after the other. From here on the food exists, so nothing throws.
  const row = await supabase.from('foods').insert({ ...food, owner_id: userId }).select('id').single();
  if (row.error) throw new Error(row.error.message);
  const id: string = row.data.id;
  // Not missed when it fails: the portion sheet offers the serving of the food itself too.
  await supabase
    .from('food_portions')
    .insert({ food_id: id, label: input.serving_label, amount: input.serving_amount })
    .then(undefined, () => undefined);
  const nutrientsKept =
    Object.keys(micronutrients).length === 0 ||
    (await supabase
      .from('food_nutrients')
      .insert({ food_id: id, per_100: micronutrients })
      .then(
        (saved) => !saved.error,
        () => false,
      ));
  return { food: created(id), nutrientsKept };
}

const ExtrasSchema = z.object({
  fiber_g_per_100: z.number().nullable(),
  sugar_g_per_100: z.number().nullable(),
  sat_fat_g_per_100: z.number().nullable(),
  sodium_mg_per_100: z.number().nullable(),
});
const NutrientsSchema = z.object({ per_100: z.record(z.string(), z.number()) }).nullable();

/** One of your foods with everything the form holds. */
export type FoodToEdit = Food & z.infer<typeof ExtrasSchema> & { micronutrients: Record<string, number> };

/** Throws when any part cannot be read: saving the form without it would erase it. */
async function readFoodToEdit(id: string): Promise<FoodToEdit> {
  const userId = await signedInUserId();
  const [food, nutrients] = await Promise.all([
    supabase
      .from('foods')
      .select(`${FOOD_COLUMNS}, fiber_g_per_100, sugar_g_per_100, sat_fat_g_per_100, sodium_mg_per_100`)
      .eq('id', id)
      .eq('owner_id', userId)
      .maybeSingle(),
    supabase.from('food_nutrients').select('per_100').eq('food_id', id).maybeSingle(),
  ]);
  if (food.error) throw new Error(food.error.message);
  if (nutrients.error) throw new Error(nutrients.error.message);
  if (!food.data) throw new Error(GONE);
  return { ...foodFromRow(food.data), ...ExtrasSchema.parse(food.data), micronutrients: NutrientsSchema.parse(nutrients.data)?.per_100 ?? {} };
}

export const foodToEditQuery = (id: string) => ({
  // Not under ['foods']: a form that is open keeps what it was opened with. Read again each time it opens.
  queryKey: ['food-to-edit', id],
  queryFn: () => readFoodToEdit(id),
  gcTime: 0,
  staleTime: Infinity,
});

/** Saves the form over one of your foods. Its source, barcode and label photo stay, and so do the meals it is in. */
export async function updateFood(food: Food, { micronutrients, ...values }: FoodValues): Promise<Food> {
  const { error } = await supabase.rpc('save_food', { p_food_id: food.id, p_food: values, p_micronutrients: micronutrients });
  if (error?.code === NO_FUNCTION) throw new Error('Foods cannot be changed yet. Nothing was saved.');
  if (error?.code === NOT_FOUND) throw new Error(GONE);
  if (error) throw new Error(error.message);
  return asFood(food.id, { micronutrients, ...values }, food);
}

/**
 * Deletes one of your foods, then its label photo. The food first: a photo that cannot be removed does not keep it, and
 * a food that cannot be deleted keeps its photo. `photoRemoved` is false when the photo is still stored.
 */
export async function deleteFood(food: Pick<Food, 'id' | 'label_photo_path'>): Promise<{ photoRemoved: boolean }> {
  // Without a sign-in no food is found either, and the photo would go while the food stays.
  await signedInUserId();
  // No row means it is gone already, as after a reply that was lost. That is what was asked for.
  const { error } = await supabase.from('foods').delete().eq('id', food.id);
  if (error) throw new Error(error.message);
  return { photoRemoved: food.label_photo_path === null || (await removeLabelPhoto(food.label_photo_path)) };
}

async function readMyFoods(): Promise<Food[]> {
  const userId = await signedInUserId();
  const rows = await allRows((from, to) => supabase.from('foods').select(FOOD_COLUMNS).eq('owner_id', userId).order('id').range(from, to));
  return rows.map(foodFromRow).sort((a, b) => a.name.localeCompare(b.name) || (a.detail ?? '').localeCompare(b.detail ?? ''));
}

/** All foods you created or scanned from a label, by name. */
export const myFoodsQuery = { queryKey: ['foods', 'mine'], queryFn: readMyFoods };
