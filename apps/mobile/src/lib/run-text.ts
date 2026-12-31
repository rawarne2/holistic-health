import { distanceText, runTime, type DistanceUnit, type Run } from '@hh/shared';

import { dayName, dayTitle } from '@/lib/day';

export const clockText = (iso: string): string => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** "Thu, Jan 7 · 6:04 PM" */
export const runWhen = (iso: string): string => `${dayName(new Date(iso))} · ${clockText(iso)}`;

/** "6:04 PM · 5.1 mi · 42:20", with "Yesterday" or "Jan 7" in front in a list of several days. */
export function runLine({ started_at, distance_m, seconds }: Pick<Run, 'started_at' | 'distance_m' | 'seconds'>, unit: DistanceUnit, withDay = false): string {
  const day = withDay ? `${dayTitle(new Date(started_at))} ` : '';
  return `${day}${clockText(started_at)} · ${distanceText(distance_m, unit)} · ${runTime(seconds)}`;
}
