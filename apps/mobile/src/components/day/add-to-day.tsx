import { router } from 'expo-router';
import { Alert } from 'react-native';

import { Button } from '@/components/button';
import { useTray } from '@/ctx/tray';
import { atClockTime, dayKey, dayName } from '@/lib/day';

type Props = {
  /** The past day to log onto. Only its calendar day counts. */
  date: Date;
  /** Runs before going to the Food tab, e.g. to close the history screen this sits in. */
  beforeOpenFood?: () => void;
};

/** "+ Add to Tue, Dec 8": logs a missed meal (the tray, dated to that day) or a missed workout onto a past day. */
export function AddToDay({ date, beforeOpenFood }: Props) {
  const { tray, dispatch } = useTray();
  const name = dayName(date);

  function addFood() {
    const eatenAt = atClockTime(date, new Date()).toISOString();
    // Dated, not labelled: with no meal type chosen, the tray guesses it from this time.
    const dateTrayAndOpen = () => {
      dispatch({ type: 'setEatenAt', eatenAt });
      beforeOpenFood?.();
      router.navigate('/food');
    };
    if (tray.editingMealId) {
      // The same question as tapping a logged meal while the tray holds something.
      Alert.alert("Replace what's in your tray?", 'Its items will be removed from the tray.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Replace',
          style: 'destructive',
          onPress: () => {
            dispatch({ type: 'clear' });
            dateTrayAndOpen();
          },
        },
      ]);
      return;
    }
    if (tray.items.length > 0) {
      Alert.alert(`Log the tray's items on ${name}?`, undefined, [
        { text: 'Log them there', onPress: dateTrayAndOpen },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    // An empty tray may still hold a time or meal type from before; start it fresh for this day.
    dispatch({ type: 'clear' });
    dateTrayAndOpen();
  }

  function addWorkout() {
    router.push({ pathname: '/workout-edit', params: { date: dayKey(date) } });
  }

  return (
    <Button
      label={`Add to ${name}`}
      icon="plus"
      kind="secondary"
      onPress={() =>
        Alert.alert(`Add to ${name}`, undefined, [
          { text: 'Food', onPress: addFood },
          { text: 'Workout', onPress: addWorkout },
          { text: 'Cancel', style: 'cancel' },
        ])
      }
    />
  );
}
