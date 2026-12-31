import { firstTrainingWeek, muscleLabel, setsIn, type TrainingDay, type TrainingMeasure, type TrainingWeek } from '@hh/shared';

import { dayFromKey, dayKey, dayRange } from '@/lib/day';
import { monthDay } from '@/lib/review-text';
import { workoutsBetween } from '@/lib/workouts';

/** The workouts of the weeks shown on `today`, up to now like the Train tab's week, each on the local day it started. */
async function trainingDays(today: string): Promise<TrainingDay[]> {
  const { start } = dayRange(dayFromKey(firstTrainingWeek(today)));
  // A page is 1,000 workouts, far more than eight weeks have.
  const workouts = await workoutsBetween(new Date(start), new Date());
  return workouts.map(({ started_at, exercises }) => ({
    day: dayKey(new Date(started_at)),
    sets: exercises.flatMap(({ exercise: { main_muscle, secondary_muscles }, sets }) =>
      sets.map(({ is_warmup }) => ({ is_warmup, main_muscle, secondary_muscles })),
    ),
  }));
}

/** Under ['workouts'], so saving or deleting a workout refreshes it; otherwise one visit does not ask again. */
export const trainingWeeksQuery = (today: string) => ({
  queryKey: ['workouts', 'weeks', firstTrainingWeek(today)],
  queryFn: () => trainingDays(today),
  staleTime: 5 * 60_000,
});

const plural = (count: number, one: string): string => `${count.toLocaleString('en-US')} ${count === 1 ? one : `${one}s`}`;

/** "3 workouts", "So far: 1 workout", "No workouts logged" */
export function weekLine({ workouts, soFar }: TrainingWeek): string {
  if (workouts === 0) return soFar ? 'No workouts logged so far' : 'No workouts logged';
  return `${soFar ? 'So far: ' : ''}${plural(workouts, 'workout')}`;
}

/** The chart in words, for VoiceOver. This week is apart, so it is never heard as fewer than the others. */
export function trainingLabel(weeks: readonly TrainingWeek[], measure: TrainingMeasure): string {
  const values = weeks.filter((week) => !week.soFar && week.workouts > 0).map((week) => setsIn(week, measure));
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const what = measure === 'all' ? 'sets' : `${muscleLabel(measure).toLowerCase()} sets`;
  const finished =
    values.length === 1
      ? `1 finished week has workouts logged, with ${plural(high, 'set')}.`
      : `${values.length} finished weeks have workouts logged, ${low === high ? `${plural(high, 'set')} each` : `from ${low} to ${plural(high, 'set')}`}.`;
  const current = weeks.at(-1)!;
  return [
    `Chart of your ${what} each week over ${weeks.length} weeks, from ${monthDay(weeks[0]!.start)}.`,
    finished,
    `This week so far: ${current.workouts > 0 ? plural(setsIn(current, measure), 'set') : 'nothing logged'}.`,
  ].join(' ');
}
