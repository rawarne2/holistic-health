/**
 * Working sets week by week, all together or for one muscle group. It only shows: no target, and more or fewer sets
 * than the week before is neither good nor bad.
 */
import { ticksFor } from "./chart";
import { countMuscles, MUSCLE_GROUPS, topGroups, type CountedSet, type MuscleGroupId } from "./muscles";
import { addDaysToKey, weekdayOf } from "./plan";

export const TRAINING_WEEKS = {
  /** Weeks shown, with the one that is not over yet. */
  weeks: 8,
  /** Weeks with a workout before there is a chart: one column says no more than its number. */
  leastWeeks: 2,
} as const;

/** A workout: the local day it started, which is the day it counts for also when it ends after midnight. */
export type TrainingDay = { day: string; sets: CountedSet[] };

export type TrainingWeek = {
  start: string;
  end: string;
  /** None is nothing logged: unknown, not zero sets. */
  workouts: number;
  sets: CountedSet[];
  /** The week of today, which is not over. */
  soFar: boolean;
};

const mondayOf = (day: string): string => addDaysToKey(day, 1 - weekdayOf(day));

/** The Monday of the first week shown on `today`. */
export const firstTrainingWeek = (today: string): string => addDaysToKey(mondayOf(today), -7 * (TRAINING_WEEKS.weeks - 1));

/** The last weeks, Monday to Sunday, oldest first, from the first one with a workout. */
export function trainingWeeks(workouts: readonly TrainingDay[], today: string): TrainingWeek[] {
  const first = firstTrainingWeek(today);
  const weeks = Array.from({ length: TRAINING_WEEKS.weeks }, (_, i): TrainingWeek => {
    const start = addDaysToKey(first, 7 * i);
    const its = workouts.filter(({ day }) => mondayOf(day) === start);
    return {
      start,
      end: addDaysToKey(start, 6),
      workouts: its.length,
      sets: its.flatMap(({ sets }) => sets),
      soFar: i === TRAINING_WEEKS.weeks - 1,
    };
  });
  const firstLogged = weeks.findIndex((week) => week.workouts > 0);
  return firstLogged < 0 ? [] : weeks.slice(firstLogged);
}

export type TrainingMeasure = "all" | MuscleGroupId;

/**
 * Sets that are not warm-ups. "all" counts each once, whatever it trains; a group counts them as `countMuscles` does,
 * with half a set for a secondary muscle, so the groups do not add up to "all".
 */
export const setsIn = ({ sets }: Pick<TrainingWeek, "sets">, measure: TrainingMeasure): number =>
  measure === "all" ? sets.filter((set) => !set.is_warmup).length : countMuscles(sets).groups[measure];

/** The groups trained in these weeks, most sets first. */
export const trainedGroups = (weeks: readonly TrainingWeek[]): MuscleGroupId[] =>
  topGroups(countMuscles(weeks.flatMap((week) => week.sets)), Object.keys(MUSCLE_GROUPS).length);

export type TrainingChart = {
  /** See `ticksFor`. The first is always 0, so a column twice as tall is twice as many. */
  ticks: number[];
  /** How tall each week is, 0 to 1, or null when nothing was logged. */
  columns: (number | null)[];
};

/** The weeks as columns, or null while there are too few to compare. */
export function trainingChart(weeks: readonly TrainingWeek[], measure: TrainingMeasure): TrainingChart | null {
  if (weeks.filter((week) => week.workouts > 0).length < TRAINING_WEEKS.leastWeeks) return null;
  const values = weeks.map((week) => (week.workouts > 0 ? setsIn(week, measure) : null));
  // At least four sets tall, so the side has whole numbers.
  const ticks = ticksFor([0, ...values.map((value) => value ?? 0)], 4);
  const top = ticks.at(-1)!;
  return { ticks, columns: values.map((value) => (value === null ? null : value / top)) };
}
