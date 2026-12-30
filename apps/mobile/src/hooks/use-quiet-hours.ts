import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { inQuietHours } from '@/lib/quiet-hours';

/**
 * Whether to show nothing about weight now: true in the quiet hours, and when that cannot be told. Null until it is
 * known. Asked again on every visit and forgotten on leaving, so an old answer never shows for a moment first.
 */
export function useQuietHours(): boolean | null {
  const [quiet, setQuiet] = useState<boolean | null>(null);
  useFocusEffect(
    useCallback(() => {
      let here = true;
      const settle = (answer: boolean) => {
        if (here) setQuiet(answer);
      };
      inQuietHours().then(settle, () => settle(true));
      return () => {
        here = false;
        setQuiet(null);
      };
    }, []),
  );
  return quiet;
}
