import { useWindowDimensions } from 'react-native';

import { useWorkoutBarSpace as useSpaceAtUsualSize } from '@/components/workout/workout-bar';

/** One line of text in the workout bar and the tray bar, at the usual text size. */
const LINE = 20;

/** How much taller those bars are than their usual height: their text grows with the text size. */
export const useBarGrowth = (): number => LINE * (useWindowDimensions().fontScale - 1);

/** The room the workout bar takes above the tab bar, at any text size; 0 when it is hidden. */
export function useWorkoutBarSpace(): number {
  const space = useSpaceAtUsualSize();
  const growth = useBarGrowth();
  return space === 0 ? 0 : space + growth;
}
