import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

let mockOffline = false;
const mockAnswer = async <T,>(data: T): Promise<T> => {
  if (mockOffline) throw new Error('Network request failed');
  return data;
};
const mockAsked = jest.fn();
/** Sets of chest in the week of December 14 and in that of the 21st. */
const mockWorkouts = [14, 21].map((day) => ({
  started_at: new Date(2026, 11, day, 18).toISOString(),
  exercises: [{ exercise: { main_muscle: 'chest', secondary_muscles: [] }, sets: [{ is_warmup: false }] }],
}));
jest.mock('@/lib/workouts', () => ({ workoutsBetween: () => mockAnswer(mockWorkouts) }));
jest.mock('@/lib/quiet-hours', () => ({ inQuietHours: () => mockAnswer(false) }));
jest.mock('@/lib/review', () => ({
  weekQuery: (start: string) => ({ queryKey: ['meals', 'week', start], queryFn: () => mockAnswer([]) }),
  withTargets: () => [{ day: '2026-12-21', eaten: null, target: null, workouts: [], runs: [] }],
  answersOf: () => null,
  suggestionQuery: (start: string) => ({ queryKey: ['target-suggestion', start], queryFn: () => mockAnswer({ decision: null, quiet: false }) }),
  reviewSeenQuery: { queryKey: ['review-seen'], queryFn: async () => '2026-12-21' },
  saveReviewSeen: async () => undefined,
}));
jest.mock('@/lib/plan', () => ({ planQuery: { queryKey: ['plan'], queryFn: () => mockAnswer({ versions: [], changes: [] }) } }));
jest.mock('@/hooks/use-distance-unit', () => ({ useDistanceUnit: () => 'mi' }));
jest.mock('@/lib/targets', () => ({ targetsQuery: { queryKey: ['targets'], queryFn: () => mockAnswer([]) } }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/components/weight/weight-card', () => ({ WeightCard: () => null }));
jest.mock('@/components/review/food-trend-card', () => ({ FoodTrendCard: () => null }));
jest.mock('@/lib/exercise-history', () => ({
  recordsQuery: {
    queryKey: ['workouts', 'records'],
    queryFn: () => {
      mockAsked();
      return mockAnswer([]);
    },
  },
}));
jest.mock('@/components/review/suggestion-card', () => ({ SuggestionCard: () => null }));
jest.mock('@/components/workout/workout-bar', () => ({ WorkoutBar: () => null }));
jest.mock('@/hooks/use-bar-space', () => ({ useWorkoutBarSpace: () => 0 }));
jest.mock('@/components/workout/exercise-choices', () => ({ TextLink: () => null }));
jest.mock('@/components/chip', () => ({ Chip: () => null }));

const { default: ProgressScreen } = jest.requireActual<typeof import('@/app/(tabs)/progress')>('@/app/(tabs)/progress');

let screen: Screen;
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 30, 12), doNotFake: ['queueMicrotask', 'nextTick'] });
});
const open = async () => {
  screen = await render(<ProgressScreen />, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) });
};
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

it('asks again on the next visit for what could not be loaded, also the cards further down', async () => {
  mockOffline = true;
  await open();
  expect(text()).toContain('Network request failed');
  await screen.focus(false);
  mockOffline = false;
  await screen.focus(true);
  expect(text()).not.toContain('Network request failed');
  expect(text()).toContain('No workouts or runs logged');
  expect(text()).toContain('Training by week');
});

it('asks again for all of it from a button beside an error, without leaving the tab', async () => {
  mockOffline = true;
  await open();
  mockOffline = false;
  await screen.press(button('Try again'));
  expect(text()).not.toContain('Network request failed');
  expect(text()).toContain('No workouts or runs logged');
  expect(text()).toContain('Your best set of each exercise shows here');
  expect(document.querySelector('button[aria-label="Try again"]')).toBeNull();
});

it('leaves alone what was loaded, and has no button without an error', async () => {
  await open();
  expect(document.querySelector('button[aria-label="Try again"]')).toBeNull();
  mockAsked.mockClear();
  await screen.focus(false);
  await screen.focus(true);
  expect(mockAsked).not.toHaveBeenCalled();
});
