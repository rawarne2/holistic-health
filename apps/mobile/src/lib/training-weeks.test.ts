import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { setsIn, trainingWeeks, weekStart, type CountedSet } from '@hh/shared';

import { dayKey } from './day';
import { trainingLabel, trainingWeeksQuery, weekLine } from './training-weeks';

type Logged = { started_at: string; exercises: { exercise: { main_muscle: string; secondary_muscles: string[] }; sets: { is_warmup: boolean }[] }[] };
let mockLogged: Logged[];
const mockAsked = jest.fn<(from: Date, to: Date) => void>();
jest.mock('@/lib/workouts', () => ({
  workoutsBetween: async (from: Date, to: Date) => {
    mockAsked(from, to);
    return mockLogged;
  },
}));

/** One workout with `sets` sets of a bench press and a warm-up, started at a local time. */
const started = (at: Date, sets: number): Logged => ({
  started_at: at.toISOString(),
  exercises: [
    {
      exercise: { main_muscle: 'mid_chest', secondary_muscles: ['triceps'] },
      sets: [{ is_warmup: true }, ...Array.from({ length: sets }, () => ({ is_warmup: false }))],
    },
  ],
});
const weeksOf = async (now: Date) => {
  jest.setSystemTime(now);
  const today = dayKey(now);
  return trainingWeeks(await trainingWeeksQuery(today).queryFn(), today);
};

beforeEach(() => {
  mockLogged = [];
  mockAsked.mockClear();
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('the workouts of the last weeks', () => {
  it('counts a workout that crosses midnight, and the week, where it started', async () => {
    // Sunday, 11:30 pm local time is already Monday in UTC.
    mockLogged = [started(new Date(2026, 11, 20, 23, 30), 3), started(new Date(2026, 11, 21, 0, 10), 5)];
    const weeks = await weeksOf(new Date(2026, 11, 30, 12));
    expect(weeks.map((week) => [week.start, week.workouts, setsIn(week, 'all'), setsIn(week, 'triceps')])).toEqual([
      ['2026-12-14', 1, 3, 1.5],
      ['2026-12-21', 1, 5, 2.5],
      ['2026-12-28', 0, 0, 0],
    ]);
  });

  it('asks from a local Monday midnight up to now, also over a clock change', async () => {
    // The clocks went back on November 1, inside these eight weeks.
    const now = new Date(2026, 11, 2, 12);
    await weeksOf(now);
    expect(mockAsked).toHaveBeenCalledWith(new Date(2026, 9, 12), now);
  });

  it.each([new Date(2026, 10, 1, 23, 59), new Date(2026, 10, 2, 0, 0), new Date(2027, 2, 14, 23, 59), new Date(2027, 2, 15, 0, 0)])(
    'starts the week that is not over where the Train tab does, at %s',
    async (now) => {
      mockLogged = [started(now, 1)];
      const week = (await weeksOf(now)).at(-1)!;
      expect(week).toMatchObject({ start: dayKey(weekStart(now)), workouts: 1, soFar: true });
    },
  );

  it('is asked again when a workout is saved or deleted', () => {
    expect(trainingWeeksQuery('2026-12-30').queryKey[0]).toBe('workouts');
  });
});

describe('the weeks in words', () => {
  const bench: CountedSet = { is_warmup: false, main_muscle: 'chest', secondary_muscles: ['triceps'] };
  const on = (day: string, sets: number) => ({ day, sets: Array.from({ length: sets }, () => bench) });
  const weeks = trainingWeeks([on('2026-12-08', 12), on('2026-12-22', 9), on('2026-12-29', 1)], '2026-12-30');

  it('says what each week had, and that this one is not over', () => {
    expect(weeks.map(weekLine)).toEqual(['1 workout', 'No workouts logged', '1 workout', 'So far: 1 workout']);
    expect(weekLine(trainingWeeks([on('2026-12-22', 9)], '2026-12-30').at(-1)!)).toBe('No workouts logged so far');
  });

  it('reads the chart with the real numbers, and this week apart', () => {
    expect(trainingLabel(weeks, 'all')).toBe(
      'Chart of your sets each week over 4 weeks, from Dec 7. 2 finished weeks have workouts logged, from 9 to 12 sets. This week so far: 1 set.',
    );
    expect(trainingLabel(weeks, 'triceps')).toBe(
      'Chart of your triceps sets each week over 4 weeks, from Dec 7. 2 finished weeks have workouts logged, from 4.5 to 6 sets. This week so far: 0.5 sets.',
    );
  });

  it('is shorter when the weeks are alike, and when nothing is logged this week', () => {
    const alike = trainingWeeks([on('2026-12-15', 9), on('2026-12-22', 9)], '2026-12-30');
    expect(trainingLabel(alike, 'all')).toBe(
      'Chart of your sets each week over 3 weeks, from Dec 14. 2 finished weeks have workouts logged, 9 sets each. This week so far: nothing logged.',
    );
    const one = trainingWeeks([on('2026-12-22', 9), on('2026-12-29', 2)], '2026-12-30');
    expect(trainingLabel(one, 'all')).toContain('1 finished week has workouts logged, with 9 sets.');
  });
});
