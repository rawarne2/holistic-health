import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { NotInQuietHours } from '@/components/review/not-in-quiet-hours';
import { TextLink } from '@/components/workout/exercise-choices';
import { foodNutrientsQuery, hasNutrients } from '@/lib/food-nutrients';
import type { Meal } from '@/lib/meals';

/** Opens the day's vitamins and minerals. Not there when no food of the day has any, or that cannot be told. */
export function NutrientsLink({ day, meals }: { day: string; meals: Meal[] }) {
  const foods = useQuery(foodNutrientsQuery(meals));
  if (!hasNutrients(foods.data)) return null;
  return (
    <NotInQuietHours>
      <TextLink label="Vitamins and minerals" onPress={() => router.push({ pathname: '/nutrients', params: { day } })} />
    </NotInQuietHours>
  );
}
