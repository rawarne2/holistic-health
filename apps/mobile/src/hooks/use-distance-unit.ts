import type { DistanceUnit } from '@hh/shared';
import { useQuery } from '@tanstack/react-query';

import { unitsQuery } from '@/lib/targets';

/** Miles or kilometers, as set on Profile. Null until that is known; miles when it cannot be read. */
export function useDistanceUnit(): DistanceUnit | null {
  const units = useQuery(unitsQuery);
  if (units.data) return units.data === 'metric' ? 'km' : 'mi';
  return units.isError ? 'mi' : null;
}
