import { useState } from 'react';
import { Alert, type ViewStyle } from 'react-native';

import { RenameFavorite } from '@/components/favorites/rename-favorite';
import { IconButton } from '@/components/icon-button';
import { MealRow } from '@/components/meal-row';
import type { FavoriteMeal } from '@/lib/favorites';

type Props = {
  meal: FavoriteMeal;
  onPress: () => void;
  onRemove: () => void;
  shape?: ViewStyle;
};

/**
 * A favorite meal in Favorites. Removing it sits behind a menu, not a heart: the copy may be all that is left of the
 * meal, and one stray tap should not lose it.
 */
export function FavoriteMealRow({ meal, onPress, onRemove, shape }: Props) {
  const [renaming, setRenaming] = useState(false);
  const mealType = meal.meal_type.charAt(0).toUpperCase() + meal.meal_type.slice(1);
  const title = meal.name ?? mealType;
  return (
    <>
      <MealRow
        meal={meal}
        title={title}
        shape={shape}
        onPress={onPress}
        action={
          <IconButton
            icon={{ ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' }}
            label={`More for ${title}`}
            onPress={() =>
              Alert.alert(title, undefined, [
                { text: 'Rename', onPress: () => setRenaming(true) },
                { text: 'Remove from favorites', style: 'destructive', onPress: onRemove },
                { text: 'Cancel', style: 'cancel' },
              ])
            }
          />
        }
      />
      <RenameFavorite visible={renaming} meal={meal} mealType={mealType} onClose={() => setRenaming(false)} />
    </>
  );
}
