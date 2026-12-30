import { MealTypeSchema, type Food } from '@hh/shared';
import { z } from 'zod';

import { sameMeal } from '@/lib/favorites-logic';
import { RecentFoodSchema } from '@/lib/foods';
import { DbError, MealItemSchema, type Meal } from '@/lib/meals';
import { supabase } from '@/lib/supabase';

const FavoriteFoodSchema = RecentFoodSchema.extend({ favorited_at: z.string() });

// Named one by one, as they are in ITEM_COLUMNS: favorite_items need not have every column meal_items gets later.
const FavoriteItemSchema = MealItemSchema.pick({
  id: true,
  food_id: true,
  position: true,
  name: true,
  detail: true,
  brand: true,
  amount: true,
  basis_unit: true,
  portion_label: true,
  kcal: true,
  protein_g: true,
  carbs_g: true,
  fat_g: true,
  numbers_from: true,
  entered_as: true,
  cooked_kind: true,
  is_generic: true,
});
const ITEM_COLUMNS = Object.keys(FavoriteItemSchema.shape).join(', ');

const FavoriteMealSchema = z.object({
  id: z.string(),
  /** What you call it; null shows its meal type. */
  name: z.string().nullable(),
  meal_type: MealTypeSchema,
  favorited_at: z.string(),
  meal_items: z.array(FavoriteItemSchema),
});

/** A favorite food, with the portion you last logged. */
export type FavoriteFood = z.infer<typeof FavoriteFoodSchema>;
/** A favorite meal: a fixed copy of what was in it when you marked it. */
export type FavoriteMeal = z.infer<typeof FavoriteMealSchema>;
export type Favorites = { foods: FavoriteFood[]; meals: FavoriteMeal[] };

/** The longest name of a favorite meal; the database holds it to this too. */
export const FAVORITE_NAME_MAX = 60;

function check(error: { message: string; code?: string } | null) {
  if (error) throw new DbError(error.message, error.code);
}

/** All of them: the database allows 200, so one read is enough. */
async function readFavorites(): Promise<Favorites> {
  const [foods, meals] = await Promise.all([
    supabase.rpc('favorite_foods'),
    supabase
      .from('favorites')
      .select(`id, name, meal_type, favorited_at:created_at, meal_items:favorite_items(${ITEM_COLUMNS})`)
      .not('meal_type', 'is', null)
      .order('created_at', { ascending: false }),
  ]);
  check(foods.error);
  check(meals.error);
  return {
    foods: FavoriteFoodSchema.array().parse(foods.data),
    meals: FavoriteMealSchema.array()
      .parse(meals.data)
      .filter((meal) => meal.meal_items.length > 0)
      .map((meal) => ({ ...meal, meal_items: [...meal.meal_items].sort((a, b) => a.position - b.position) })),
  };
}

export const favoritesQuery = {
  // Under ['foods'], which every screen that logs or adds a food refreshes: the amount last logged is part of this.
  queryKey: ['foods', 'favorites'],
  queryFn: readFavorites,
  // Asked for by every heart, so not read again each time a sheet opens.
  staleTime: 5 * 60 * 1000,
  // An answer from the database, such as a table it does not have, is the same the next time. Only a lost connection is
  // tried again.
  retry: (failures: number, error: Error) => !(error instanceof DbError && error.code) && failures < 3,
};

export async function addFavoriteFood(food: Pick<Food, 'id'>): Promise<void> {
  // Already one, marked on another phone: fine.
  const { error } = await supabase
    .from('favorites')
    .upsert({ food_id: food.id }, { onConflict: 'user_id,food_id', ignoreDuplicates: true });
  check(error);
}

export async function removeFavoriteFood(food: Pick<Food, 'id'>): Promise<void> {
  const { error } = await supabase.from('favorites').delete().eq('food_id', food.id);
  check(error);
}

/** Copies the meal as it is now. */
export async function addFavoriteMeal(meal: Pick<Meal, 'meal_type' | 'meal_items'>): Promise<void> {
  const { error } = await supabase.rpc('save_favorite_meal', { p_meal_type: meal.meal_type, p_items: meal.meal_items });
  check(error);
}

export async function removeFavoriteMeal(favorites: Favorites, meal: Pick<Meal, 'meal_items'>): Promise<void> {
  const ids = sameMeal(favorites, meal).map(({ id }) => id);
  const { error } = await supabase.from('favorites').delete().in('id', ids);
  check(error);
}

/** Null, or a blank name, goes back to the meal type. */
export async function renameFavorite(id: string, name: string): Promise<void> {
  const { error } = await supabase.from('favorites').update({ name: name.trim() || null }).eq('id', id);
  check(error);
}
