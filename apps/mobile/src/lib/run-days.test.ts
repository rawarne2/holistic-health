import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import type { Run } from '@hh/shared';

/** A run that starts at 11:50 pm, and one ten minutes into the next day. */
const mockRuns = [
  { id: 'late', started_at: new Date(2026, 11, 29, 23, 50).toISOString(), distance_m: 5000, seconds: 1800 },
  { id: 'after', started_at: new Date(2026, 11, 30, 0, 10).toISOString(), distance_m: 3000, seconds: 1200 },
] as Run[];
jest.mock('@/lib/runs', () => ({ runsBetween: async () => mockRuns }));
jest.mock('@/lib/workouts', () => ({ workoutsBetween: async () => [] }));
jest.mock('@/lib/quiet-hours', () => ({ inQuietHours: async () => false }));
jest.mock('@/lib/foods', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('@/lib/supabase', () => {
  const empty = { data: [], error: null };
  const query = { select: () => query, gte: () => query, lt: async () => empty, lte: async () => empty };
  return { supabase: { from: () => query } };
});

const { checkInQuery } = jest.requireActual<typeof import('./check-ins')>('./check-ins');
const { weekQuery } = jest.requireActual<typeof import('./review')>('./review');

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 30, 12), doNotFake: ['queueMicrotask', 'nextTick'] });
});
afterEach(() => {
  jest.useRealTimers();
});

it('puts a run at 11:50 pm on that day for the check-in', async () => {
  const { days } = await checkInQuery('2026-12-30').queryFn();
  expect(days.map(({ day, workouts }) => [day, workouts])).toEqual([
    ['2026-12-29', [{ name: null, cardioOnly: false, run: { meters: 5000 } }]],
    ['2026-12-30', [{ name: null, cardioOnly: false, run: { meters: 3000 } }]],
  ]);
});

it('and for the weekly review', async () => {
  const week = await weekQuery('2026-12-28').queryFn();
  expect(week.map(({ day, runs }) => [day, runs.map((run) => run.meters)]).filter(([, runs]) => runs.length > 0)).toEqual([
    ['2026-12-29', [5000]],
    ['2026-12-30', [3000]],
  ]);
});
