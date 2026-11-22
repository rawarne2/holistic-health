/** A row of the Log screen's "All" recents: a food you logged or created, or a past meal. */
export type RecentEntry<F, M> = { kind: 'food'; food: F } | { kind: 'meal'; meal: M };

/** Past meals worth relogging as a set: two or more items. A one-item log is a food, not a meal. */
export const pastMeals = <M extends { meal_items: unknown[] }>(meals: M[]): M[] =>
  meals.filter((meal) => meal.meal_items.length >= 2);

/**
 * Foods and meals in one list, most recent first: foods by when you last logged them, meals by
 * when you ate them. Foods you created but never logged come last, in the order given.
 */
export function mixRecents<F extends { last_logged_at: string | null }, M extends { eaten_at: string }>(
  foods: F[],
  meals: M[],
): RecentEntry<F, M>[] {
  const dated = [
    ...foods.flatMap((food) =>
      food.last_logged_at ? [{ at: Date.parse(food.last_logged_at), entry: { kind: 'food' as const, food } }] : [],
    ),
    ...meals.map((meal) => ({ at: Date.parse(meal.eaten_at), entry: { kind: 'meal' as const, meal } })),
  ].sort((a, b) => b.at - a.at);
  const neverLogged = foods.filter((food) => !food.last_logged_at).map((food) => ({ kind: 'food' as const, food }));
  return [...dated.map(({ entry }) => entry), ...neverLogged];
}
