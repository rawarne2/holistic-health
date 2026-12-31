import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { NotInQuietHours } from '@/components/review/not-in-quiet-hours';
import { TextLink } from '@/components/workout/exercise-choices';
import { foodNutrientsQuery, hasNutrients } from '@/lib/food-nutrients';
import type { Meal } from '@/lib/meals';

type Props = { day: string; meals: Meal[] };

/** Opens the day's vitamins and minerals. Not there when no food of the day has any, or that cannot be told. */
export function NutrientsLink(props: Props) {
  // A new one for each day, so what is kept while loading is never another day's.
  return <DayLink key={props.day} {...props} />;
}

function DayLink({ day, meals }: Props) {
  // While a newly logged food loads, the last answer keeps the link in place.
  const foods = useQuery({ ...foodNutrientsQuery(meals), placeholderData: keepPreviousData });
  if (!hasNutrients(foods.data)) return null;
  return (
    <NotInQuietHours>
      <TextLink label="Vitamins and minerals" onPress={() => router.push({ pathname: '/nutrients', params: { day } })} />
    </NotInQuietHours>
  );
}
