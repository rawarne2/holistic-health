import type { TargetSuggestion } from '@hh/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

/** The newest week opened on this phone. */
let mockSeen: string | null = null;
let mockQuiet = false;
jest.mock('@/lib/quiet-hours', () => ({ inQuietHours: async () => mockQuiet }));
// The Progress tab reaches the database client through its weight and best sets cards.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/components/weight/weight-card', () => ({ WeightCard: () => null }));
jest.mock('@/lib/review', () => ({
  weekQuery: (start: string) => ({ queryKey: ['meals', 'week', start], queryFn: async () => [] }),
  withTargets: () => [{ day: '2026-12-21', eaten: null, target: null, workouts: [], runs: [] }],
  answersOf: () => null,
  suggestionQuery: (start: string) => ({ queryKey: ['target-suggestion', start], queryFn: async () => ({ decision: null, quiet: false }) }),
  reviewSeenQuery: { queryKey: ['review-seen'], queryFn: async () => mockSeen },
  saveReviewSeen: async (start: string) => {
    mockSeen = start;
  },
}));
jest.mock('@/lib/plan', () => ({ planQuery: { queryKey: ['plan'], queryFn: async () => ({ versions: [], changes: [] }) } }));
jest.mock('@/hooks/use-distance-unit', () => ({ useDistanceUnit: () => 'mi' }));
jest.mock('@/lib/targets', () => ({ targetsQuery: { queryKey: ['targets'], queryFn: async () => [] } }));
jest.mock('@/components/review/food-trend-card', () => ({ FoodTrendCard: () => null }));
jest.mock('@/components/review/records-card', () => ({ RecordsCard: () => null }));
jest.mock('@/components/review/training-weeks-card', () => ({ TrainingWeeksCard: () => <p>By week</p> }));
jest.mock('@/components/review/suggestion-card', () => ({ SuggestionCard: (_: { suggestion: TargetSuggestion }) => null }));
jest.mock('@/components/workout/workout-bar', () => ({ WorkoutBar: () => null, useWorkoutBarSpace: () => 0 }));

const { default: ProgressScreen } = jest.requireActual<typeof import('@/app/(tabs)/progress')>('@/app/(tabs)/progress');
const { ReviewReady } = jest.requireActual<typeof import('./review-ready')>('./review-ready');

/** Sunday, December 27, 2026 ends the week of the 21st. */
const sunday = (hour: number) => new Date(2026, 11, 27, hour);
const READY = 'Your week is ready to look back on';

let screen: Screen;
const open = async (element: React.ReactElement) => {
  screen = await render(element, { client: new QueryClient() });
};
beforeEach(() => {
  mockSeen = null;
  mockQuiet = false;
  jest.useFakeTimers({ now: sunday(16), doNotFake: ['queueMicrotask', 'nextTick'] });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('ReviewReady', () => {
  it('shows from Sunday 5 pm on a screen opened before', async () => {
    mockSeen = '2026-12-14';
    await open(<ReviewReady today="2026-12-27" />);
    expect(text()).toBe('');
    jest.setSystemTime(sunday(18));
    await screen.appState('active');
    expect(text()).toContain(READY);
  });
});

describe('ProgressScreen', () => {
  it('moves on to the new week when the app comes back to it', async () => {
    await open(<ProgressScreen />);
    expect(text()).toContain('Dec 14 – 20');
    expect(mockSeen).toBe('2026-12-14');
    jest.setSystemTime(sunday(18));
    await screen.appState('active');
    expect(text()).toContain('Dec 21 – 27');
    expect(mockSeen).toBe('2026-12-21');
  });

  it('opens a new week as the latest, even if an older one was left on screen', async () => {
    await open(<ProgressScreen />);
    await screen.press(button('Week before'));
    await screen.press(button('Week before'));
    expect(text()).toContain('Nov 30 – Dec 6');
    await screen.focus(false);
    jest.setSystemTime(sunday(18));
    await screen.appState('active');
    // Not opened yet, so Today may still mention it.
    expect(mockSeen).toBe('2026-12-14');
    await screen.focus(true);
    expect(text()).toContain('Dec 21 – 27');
    expect(mockSeen).toBe('2026-12-21');
  });

  it('keeps an older week on screen after a visit to another tab', async () => {
    await open(<ProgressScreen />);
    await screen.press(button('Week before'));
    await screen.focus(false);
    await screen.focus(true);
    expect(text()).toContain('Dec 7 – 13');
  });

  it('shows the food of the week outside the quiet hours', async () => {
    await open(<ProgressScreen />);
    expect(text()).toContain('No food was logged this week.');
    expect(text()).toContain('Training');
  });

  it('leaves the food out in the quiet hours, and keeps the training', async () => {
    mockQuiet = true;
    await open(<ProgressScreen />);
    expect(text()).not.toContain('Food');
    expect(text()).not.toContain('food');
    expect(text()).toContain('Training');
    expect(text()).toContain('By week');
  });
});
