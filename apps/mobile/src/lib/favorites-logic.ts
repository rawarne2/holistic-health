import { mealSignature } from '@hh/shared';

type MealContents = { meal_items: Parameters<typeof mealSignature>[0] };
type Marked = { id: string; favorited_at: string };

/** What tells a favorite food apart. */
export const foodKey = (id: string) => `food:${id}`;

/**
 * What tells a favorite meal apart: what is in it. A favorite is a copy, so it has no tie to the meal it was made from;
 * any logged meal with the same foods and amounts shows as the favorite.
 */
export const mealKey = (meal: MealContents) => `meal:${mealSignature(meal.meal_items)}`;

/** The keys of all your favorites. */
export const favoriteKeys = (favorites: { foods: Marked[]; meals: MealContents[] }): Set<string> =>
  new Set([...favorites.foods.map(({ id }) => foodKey(id)), ...favorites.meals.map(mealKey)]);

/** The favorites that hold the same meal: one, or more when it was marked on two phones. */
export const sameMeal = <M extends MealContents>(favorites: { foods: unknown[]; meals: M[] }, meal: MealContents): M[] =>
  favorites.meals.filter((one) => mealKey(one) === mealKey(meal));

/** Favorite foods and meals in one list, last marked first. */
export function favoriteRows<F extends Marked, M extends Marked>(favorites: { foods: F[]; meals: M[] }) {
  return [
    ...favorites.foods.map((food) => ({ kind: 'food' as const, at: Date.parse(food.favorited_at), food })),
    ...favorites.meals.map((meal) => ({ kind: 'meal' as const, at: Date.parse(meal.favorited_at), meal })),
  ].sort((a, b) => b.at - a.at);
}
