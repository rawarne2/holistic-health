import { addDaysToKey, distanceText, type DistanceUnit, type WeekReview } from '@hh/shared';

import { dayFromKey } from '@/lib/day';
import { grouped } from '@/lib/target-text';

/** "Dec 21" */
export const monthDay = (key: string) => dayFromKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** "Dec 21 – 27", or "Dec 28 – Jan 3". */
export function weekTitle(start: string, end: string): string {
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `${monthDay(start)} – ${sameMonth ? Number(end.slice(8)) : monthDay(end)}`;
}

/** "306 kcal under your target of 2,350" */
export function againstTarget(average: number, target: number, unit: string): string {
  const away = Math.round(average) - Math.round(target);
  const of = `your target of ${grouped(Math.round(target))}`;
  return away === 0 ? `right at ${of}` : `${grouped(Math.abs(away))} ${unit} ${away > 0 ? 'over' : 'under'} ${of}`;
}

/** "3 workouts, 150 min" and "2 runs, 8 mi", each only when there are any. */
export function trainingLines({ workouts, minutes, runs, run_m }: Pick<WeekReview, 'workouts' | 'minutes' | 'runs' | 'run_m'>, unit: DistanceUnit): string[] {
  const lines = [
    workouts > 0 ? `${workouts} ${workouts === 1 ? 'workout' : 'workouts'}, ${minutes} min` : null,
    runs > 0 ? `${runs} ${runs === 1 ? 'run' : 'runs'}, ${distanceText(run_m, unit)}` : null,
  ].filter((line) => line !== null);
  return lines.length > 0 ? lines : ['No workouts or runs logged'];
}

/** Whether Today mentions the review: from the end of its week to the Tuesday after, until it is opened. */
export function isReviewNew(today: string, start: string, seen: string | null): boolean {
  return today <= addDaysToKey(start, 8) && (seen === null || seen < start);
}
