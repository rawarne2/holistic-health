import type { Food } from '@hh/shared';

import { IconButton } from '@/components/icon-button';
import { useFavorites, type FavoriteToggle } from '@/hooks/use-favorites';

/** A heart, filled in for a favorite. Nothing when favorites cannot be read (`favorite` is null). */
export function FavoriteButton({ favorite, label }: { favorite: FavoriteToggle | null; label: string }) {
  if (!favorite) return null;
  return (
    <IconButton
      icon={
        favorite.on
          ? { ios: 'heart.fill', android: 'favorite', web: 'favorite' }
          : { ios: 'heart', android: 'favorite_border', web: 'favorite_border' }
      }
      label={label}
      selected={favorite.on}
      color={favorite.on ? 'accent' : 'textSecondary'}
      onPress={favorite.toggle}
    />
  );
}

/** The heart of a food, on its portion sheet. */
export function FavoriteFoodButton({ food }: { food: Food }) {
  return <FavoriteButton favorite={useFavorites().food(food)} label={`Favorite ${food.name}`} />;
}
