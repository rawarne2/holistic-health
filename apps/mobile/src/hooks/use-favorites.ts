import type { Food } from '@hh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import { Alert } from 'react-native';

import { addFavoriteFood, addFavoriteMeal, favoritesQuery, removeFavoriteFood, removeFavoriteMeal } from '@/lib/favorites';
import { favoriteKeys, foodKey, mealKey } from '@/lib/favorites-logic';
import type { Meal } from '@/lib/meals';

/** Whether something is a favorite, and what marks or unmarks it. */
export type FavoriteToggle = { on: boolean; toggle: () => void };

type Change = { key: string; on: boolean; save: () => Promise<void> };

/**
 * Your favorites. `favorites` is undefined, and `food` and `meal` give null, until they are read and when they cannot
 * be: then nothing about favorites is shown, and nothing else on the screen changes.
 */
export function useFavorites() {
  const queryClient = useQueryClient();
  const { data: favorites } = useQuery(favoritesQuery);
  const keys = useMemo(() => (favorites ? favoriteKeys(favorites) : null), [favorites]);

  // Set synchronously on tap, so a quick double tap can't save twice.
  const saving = useRef(false);
  const change = useMutation({
    mutationFn: ({ save }: Change) => save(),
    onError: (error) => Alert.alert('Your favorites did not change', error.message),
    // Pending until the list is read again, so the heart does not flash back in between. After a failure it goes back at
    // once: without a connection, reading takes seconds to give up.
    onSettled: async (_, error) => {
      const read = queryClient.invalidateQueries({ queryKey: favoritesQuery.queryKey });
      if (!error) await read;
      saving.current = false;
    },
  });

  function toggleFor(key: string, save: (on: boolean) => Promise<void>): FavoriteToggle | null {
    if (!keys) return null;
    // While it saves, the heart already shows what you chose.
    const on = change.isPending && change.variables.key === key ? change.variables.on : keys.has(key);
    return {
      on,
      toggle: () => {
        if (saving.current) return;
        saving.current = true;
        change.mutate({ key, on: !on, save: () => save(!on) });
      },
    };
  }

  return {
    favorites,
    food: (food: Pick<Food, 'id'>) => toggleFor(foodKey(food.id), (on) => (on ? addFavoriteFood(food) : removeFavoriteFood(food))),
    meal: (meal: Pick<Meal, 'meal_type' | 'meal_items'>) =>
      toggleFor(mealKey(meal), (on) => (on || !favorites ? addFavoriteMeal(meal) : removeFavoriteMeal(favorites, meal))),
  };
}
