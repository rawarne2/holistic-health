import {
  clockText,
  recordText,
  type ExerciseKind,
  type ExerciseTrend,
  type FoodMeasure,
  type FoodWeek,
  type LineChart,
  type SetValues,
  type TrendMeasure,
} from '@hh/shared';

import { monthDay } from '@/lib/review-text';
import { grouped } from '@/lib/target-text';
import { axisDay } from '@/lib/weight-text';

const plural = (count: number, one: string): string => `${count.toLocaleString('en-US')} ${count === 1 ? one : `${one}s`}`;

/** "155 lb", "12 reps", "1:30", "3.1 mi" */
export function valueText({ measure, unit }: ExerciseTrend, value: number): string {
  if (measure === 'seconds') return clockText(value);
  return measure === 'reps' ? plural(value, 'rep') : `${value.toLocaleString('en-US')} ${unit}`;
}

/** A number at the side of a chart. Times all look like a clock there, "0:45" and not "45 sec". */
export function tickText(measure: TrendMeasure, tick: number): string {
  if (measure !== 'seconds') return tick.toLocaleString('en-US');
  return tick < 60 ? `0:${String(tick).padStart(2, '0')}` : clockText(tick);
}

const WHAT: Record<TrendMeasure, string> = {
  weight: 'the heaviest set of a workout, however many reps it had',
  reps: 'the most reps in one set of a workout',
  seconds: 'the longest set of a workout',
  distance: 'the farthest distance in one set of a workout',
};
const NOTES = {
  added_weight: ' Added weight is not in the chart, only in the list below.',
  no_distance: ' Workouts without a distance are only in the list below.',
};

/** What each dot is. */
export const trendCaption = ({ measure, note }: ExerciseTrend): string =>
  `Each dot is ${WHAT[measure]}. Warm-ups are left out.${note ? NOTES[note] : ''}`;

const UNIT_WORDS = { lb: 'pound', kg: 'kilogram', mi: 'mile', km: 'kilometer' } as const;

function spoken({ measure, unit }: ExerciseTrend, value: number): string {
  if (measure === 'seconds') {
    const parts = [
      [Math.floor(value / 3600), 'hour'],
      [Math.floor(value / 60) % 60, 'minute'],
      [value % 60, 'second'],
    ] as const;
    return parts.filter(([count]) => count > 0).map(([count, one]) => plural(count, one)).join(' ');
  }
  return plural(value, unit ? UNIT_WORDS[unit] : 'rep');
}

/** An exercise's chart in words, for VoiceOver. */
export function trendLabel(name: string, trend: ExerciseTrend, { from, to, dots }: LineChart, today: string): string {
  // The chart may leave out the oldest ones.
  const values = trend.points.slice(-dots.length).map((point) => point.value);
  const [low, high, first, latest] = [Math.min(...values), Math.max(...values), values[0]!, values.at(-1)!];
  const title = `Chart of ${name}, ${axisDay(from, today)} to ${axisDay(to, today)}.`;
  if (values.length === 1) return `${title} 1 workout, ${spoken(trend, latest)}.`;
  if (low === high) return `${title} ${values.length} workouts, ${spoken(trend, latest)} each time.`;
  const lowest = trend.measure === 'seconds' ? spoken(trend, low) : low.toLocaleString('en-US');
  return `${title} ${values.length} workouts, from ${lowest} to ${spoken(trend, high)}. The first was ${spoken(trend, first)}, the latest ${spoken(trend, latest)}.`;
}

/** The sets of one workout: "155 lb × 5, 155 lb × 4", with the warm-ups apart. Sets with nothing in them are left out. */
export function setsText(kind: ExerciseKind, sets: readonly SetValues[]): { working: string; warmUps: string } {
  const list = (warmUp: boolean) =>
    sets
      .filter((set) => set.is_warmup === warmUp)
      .map((set) => recordText(kind, set))
      .filter((text) => text !== '')
      .join(', ');
  return { working: list(false), warmUps: list(true) };
}

/** "5 days logged" */
export const daysLoggedText = (days: number): string => (days === 0 ? 'No days logged' : `${plural(days, 'day')} logged`);

/** How many days the averages rest on: "5", or "3 to 7" when it differs by week. */
export function averagedOver(weeks: readonly FoodWeek[]): string {
  const days = weeks.filter((week) => week.average).map((week) => week.daysLogged);
  const [least, most] = [Math.min(...days), Math.max(...days)];
  return least === most ? `${least}` : `${least} to ${most}`;
}

/** The food chart in words, for VoiceOver. */
export function foodTrendLabel(weeks: readonly FoodWeek[], measure: FoodMeasure): string {
  const shown = weeks.filter((week) => week.average);
  const values = shown.map((week) => week.average![measure]);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const target = shown.at(-1)?.target?.[measure];
  const what = measure === 'kcal' ? 'calories' : 'grams of protein';
  return [
    `Chart of your average ${what} a day over ${weeks.length} weeks, ${monthDay(weeks[0]!.start)} to ${monthDay(weeks.at(-1)!.end)}.`,
    `${shown.length} weeks have enough days logged, ${low === high ? `${grouped(low)} each week` : `from ${grouped(low)} to ${grouped(high)}`}.`,
    `The latest is ${grouped(values.at(-1)!)}${target ? `, with a target of ${grouped(target)}` : ''}.`,
  ].join(' ');
}
