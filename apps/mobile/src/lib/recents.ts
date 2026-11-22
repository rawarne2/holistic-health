/**
 * A row of the Log screen's "All" recents: a food you logged or created, a past meal, or an item
 * you logged without a database food (an AI estimate, say).
 */
export type RecentEntry<F, M, E = never> =
  | { kind: 'food'; food: F }
  // A kind with nothing in it (no meals or no estimates passed) is left out, so callers need not handle it.
  | ([M] extends [never] ? never : { kind: 'meal'; meal: M })
  | ([E] extends [never] ? never : { kind: 'estimate'; item: E });

/** Past meals worth relogging as a set: two or more items. A one-item log is a food, not a meal. */
export const pastMeals = <M extends { meal_items: unknown[] }>(meals: M[]): M[] =>
  meals.filter((meal) => meal.meal_items.length >= 2);

const nameKey = (name: string) => name.trim().toLowerCase();

/** One item per name (ignoring case and surrounding spaces), the most recently logged, newest first. */
export function latestByName<E extends { name: string; created_at: string }>(items: E[]): E[] {
  const newest = new Map<string, { at: number; item: E }>();
  for (const item of items) {
    const key = nameKey(item.name);
    const at = Date.parse(item.created_at);
    const kept = newest.get(key);
    if (!kept || at > kept.at) newest.set(key, { at, item });
  }
  return [...newest.values()].sort((a, b) => b.at - a.at).map(({ item }) => item);
}

/** A stable list key for an estimated item, from its name. */
export const estimateKey = (name: string) => `estimate:${nameKey(name)}`;

/**
 * Foods, meals and estimated items in one list, most recent first: foods by when you last logged
 * them, meals by when you ate them, estimated items by when you logged them. Foods you created
 * but never logged come last, in the order given.
 */
export function mixRecents<
  F extends { last_logged_at: string | null },
  M extends { eaten_at: string },
  E extends { created_at: string } = never,
>(foods: F[], meals: M[], estimates: E[] = []): RecentEntry<F, M, E>[] {
  const dated = [
    ...foods.flatMap((food) =>
      food.last_logged_at ? [{ at: Date.parse(food.last_logged_at), entry: { kind: 'food' as const, food } }] : [],
    ),
    ...meals.map((meal) => ({ at: Date.parse(meal.eaten_at), entry: { kind: 'meal' as const, meal } })),
    ...estimates.map((item) => ({ at: Date.parse(item.created_at), entry: { kind: 'estimate' as const, item } })),
  ].sort((a, b) => b.at - a.at);
  const neverLogged = foods.filter((food) => !food.last_logged_at).map((food) => ({ kind: 'food' as const, food }));
  // TypeScript can't resolve RecentEntry's conditional kinds inside this generic body; with no meals or
  // estimates passed, those arrays are empty, so leaving their kinds out of the type is sound.
  return [...dated.map(({ entry }) => entry), ...neverLogged] as RecentEntry<F, M, E>[];
}

/** The lowercase words of a name or query, split on spaces and punctuation. */
const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Items whose name matches a search: every word typed starts some word of the name, ignoring case
 * ("app" and "red apple" both match "Red apple"). Keeps the order given; a blank query matches nothing.
 */
export function matchByName<E extends { name: string }>(items: E[], query: string): E[] {
  const wanted = words(query);
  if (wanted.length === 0) return [];
  return items.filter((item) => {
    const have = words(item.name);
    return wanted.every((word) => have.some((name) => name.startsWith(word)));
  });
}
