import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useState } from 'react';

import { inQuietHours } from '@/lib/quiet-hours';

/** The Coach tab resets this when the quiet hours may have started, so a screen already open asks again. */
export const QUIET_HOURS_KEY = ['quiet-hours'];

/**
 * Whether to show nothing about weight now: true in the quiet hours, and when that cannot be told. Null until it is
 * known. Asked again on every visit, and null meanwhile, so an old answer never shows for a moment first.
 */
export function useQuietHours(): boolean | null {
  const focused = useIsFocused();
  const { data, isError, isFetching } = useQuery({
    queryKey: QUIET_HOURS_KEY,
    queryFn: () => inQuietHours(),
    enabled: focused,
    // Always asked again, whatever was answered before; and a failure is an answer: stay quiet.
    staleTime: 0,
    retry: false,
    // Only on a visit or a reset: asking in between would close a weight half typed.
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
  // A card that comes later, such as after a week arrow, asks again. Those already answered on this visit stay on
  // screen meanwhile, and follow the new answer when it is there.
  const [answered, setAnswered] = useState(false);
  if (answered && !focused) setAnswered(false);
  if (!answered && focused && !isFetching) setAnswered(true);
  if (!focused || (isFetching && !answered)) return null;
  return isError ? true : (data ?? null);
}
