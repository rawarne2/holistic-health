import { router } from 'expo-router';
import { Alert } from 'react-native';

import { useTray } from '@/ctx/tray';
import { atClockTime, dayName } from '@/lib/day';

/** Opens the Food tab with the tray dated to a past day, first asking about anything already in the tray. */
export function useAddFoodTo() {
  const { tray, dispatch } = useTray();

  /** `date`: only its calendar day counts. `beforeOpen` runs before going to the Food tab, e.g. to close a screen. */
  return function addFoodTo(date: Date, beforeOpen?: () => void) {
    const eatenAt = atClockTime(date, new Date()).toISOString();
    // Dated, not labelled: with no meal type chosen, the tray guesses it from this time.
    const dateTrayAndOpen = () => {
      dispatch({ type: 'setEatenAt', eatenAt });
      beforeOpen?.();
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
      Alert.alert(`Log the tray's items on ${dayName(date)}?`, undefined, [
        { text: 'Log them there', onPress: dateTrayAndOpen },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    // An empty tray may still hold a time or meal type from before; start it fresh for this day.
    dispatch({ type: 'clear' });
    dateTrayAndOpen();
  };
}
