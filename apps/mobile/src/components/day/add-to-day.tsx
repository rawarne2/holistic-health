import { router } from 'expo-router';
import { Alert } from 'react-native';

import { Button } from '@/components/button';
import { useAddFoodTo } from '@/hooks/use-add-food-to';
import { dayKey, dayName } from '@/lib/day';

type Props = {
  /** The past day to log onto. Only its calendar day counts. */
  date: Date;
  /** Runs before going to the Food tab, e.g. to close the history screen this sits in. */
  beforeOpenFood?: () => void;
};

/** "+ Add to Tue, Dec 8": logs a missed meal (the tray, dated to that day) a workout or a run onto a past day. */
export function AddToDay({ date, beforeOpenFood }: Props) {
  const addFoodTo = useAddFoodTo();
  const name = dayName(date);

  function addWorkout() {
    router.push({ pathname: '/workout-edit', params: { date: dayKey(date) } });
  }

  function addRun() {
    router.push({ pathname: '/run-edit', params: { date: dayKey(date) } });
  }

  return (
    <Button
      label={`Add to ${name}`}
      icon="plus"
      kind="secondary"
      onPress={() =>
        Alert.alert(
          `Add to ${name}`,
          undefined,
          [
            { text: 'Food', onPress: () => addFoodTo(date, { beforeOpen: beforeOpenFood }) },
            { text: 'Workout', onPress: addWorkout },
            { text: 'Run', onPress: addRun },
            { text: 'Cancel', style: 'cancel' },
          ],
          // Android shows three buttons at most: there a tap outside stands in for Cancel.
          { cancelable: true },
        )
      }
    />
  );
}
