import type { CheckInRow, LoggedDay, PlanSession, TrainingPlan } from '@hh/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

/** What the database holds, and what the phone sent it. */
const db = {
  days: [] as LoggedDay[],
  rows: [] as CheckInRow[],
  quiet: false,
  offline: false,
};
const mockDb = db;
const mockSaved = jest.fn();

jest.mock('@/lib/check-ins', () => ({
  checkInsOnQuery: { queryKey: ['check-ins-on'], queryFn: async () => true },
  checkInQuery: (today: string) => ({
    queryKey: ['meals', 'check-in', today],
    queryFn: async () => ({ days: [...mockDb.days], rows: [...mockDb.rows], quiet: mockDb.quiet }),
  }),
  saveCheckIn: async (row: Partial<CheckInRow>) => {
    if (mockDb.offline) throw new Error('No connection');
    mockSaved(row);
    mockDb.rows.push({ food_answer: null, training_answer: null, dismissed_at: null, ...row } as CheckInRow);
    return true;
  },
  answerCheckIn: async (askedOn: string, answer: Partial<CheckInRow>) => {
    if (mockDb.offline) throw new Error('No connection');
    mockDb.rows = mockDb.rows.map((row) => (row.asked_on === askedOn ? { ...row, ...answer } : row));
  },
}));
jest.mock('@/lib/plan', () => ({
  planQuery: { queryKey: ['plan'], queryFn: async () => mockPlan },
}));
const mockAddFoodTo = jest.fn();
jest.mock('@/hooks/use-add-food-to', () => ({ useAddFoodTo: () => mockAddFoodTo }));

const { router } = jest.requireMock<typeof import('expo-router')>('expo-router');
const { CheckInCard } = jest.requireActual<typeof import('./check-in-card')>('./check-in-card');

const session = (key: string, name: string): PlanSession => ({ key, kind: 'workout', name, distance: null, distance_unit: 'mi', exercises: [] });
/** A push day every Tuesday. */
const mockPlan: TrainingPlan = {
  versions: [{ effective_from: '2026-12-01', days: [[], [session('push', 'Push day')], [], [], [], [], []] }],
  changes: [],
};
const TODAY = '2026-12-30';
const YESTERDAY = '2026-12-29';
const at = (hour: number, minute = 0) => new Date(2026, 11, 30, hour, minute);

let screen: Screen;
const mockShown = jest.fn();
async function open(options: { focused?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  screen = await render(<CheckInCard today={TODAY} workouts={[]} runs={[]} onShown={mockShown} />, { client, focused: options.focused ?? true });
}

beforeEach(() => {
  jest.useFakeTimers({ now: at(9), doNotFake: ['queueMicrotask', 'nextTick'] });
  mockSaved.mockClear();
  mockAddFoodTo.mockClear();
  Object.assign(db, { rows: [], quiet: false, offline: false });
  // Eight days of food; nothing at all yesterday.
  db.days = Array.from({ length: 8 }, (_, i) => ({ day: `2026-12-${22 + i}`, mealHours: [8, 12, 19], workouts: [] }));
  db.days[7] = { day: YESTERDAY, mealHours: [], workouts: [] };
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('CheckInCard with a planned run', () => {
  const week = mockPlan.versions[0].days;
  const [push] = week[1];
  afterEach(() => {
    week[1] = [push];
  });

  it('offers to log the run, and the workout only when one is open too', async () => {
    const run: PlanSession = { ...push, key: 'easy', kind: 'run', name: 'Easy run' };
    week[1] = [run];
    await open();
    expect(document.querySelector('button[aria-label="Log workout"]')).toBeNull();
    await screen.press(button('Log run'));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/run-edit', params: { date: YESTERDAY, plannedKey: 'easy' } });
    await screen.close();
    db.rows = [];
    week[1] = [run, push];
    await open();
    expect(button('Log workout')).toBeTruthy();
  });
});

describe('CheckInCard', () => {
  it('asks once it is on screen', async () => {
    await open();
    expect(mockSaved).toHaveBeenCalledWith({ asked_on: TODAY, day: YESTERDAY, asks_food: true, asks_training: true });
    expect(text()).toContain('Anything to log for food or training?');
  });

  it('says whether there is something to show', async () => {
    await open();
    expect(mockShown).toHaveBeenLastCalledWith(true);
    await screen.press(button('Close this question'));
    expect(mockShown).toHaveBeenLastCalledWith(false);
  });

  it('does not use up the question of the day behind another tab or screen', async () => {
    await open({ focused: false });
    expect(mockSaved).not.toHaveBeenCalled();
    await screen.focus(true);
    expect(mockSaved).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Anything to log for food or training?');
  });

  it('asks when the app comes back after 8, though it was opened before', async () => {
    jest.setSystemTime(at(7, 50));
    await open();
    expect(text()).toBe('');
    jest.setSystemTime(at(8, 30));
    await screen.appState('active');
    expect(text()).toContain('Anything to log for food or training?');
  });

  it('goes away at 9 pm while it is on screen', async () => {
    jest.setSystemTime(at(20, 59));
    await open();
    expect(text()).toContain('Anything to log for food?');
    await screen.wait(2 * 60_000);
    expect(text()).toBe('');
  });

  it('closes the training part when yesterday\'s workout was logged from it', async () => {
    await open();
    await screen.focus(false);
    db.days[7] = { day: YESTERDAY, mealHours: [], workouts: [{ name: 'Push day', cardioOnly: false }] };
    await screen.focus(true);
    expect(text()).toContain('Anything to log for food?');
    expect(text()).not.toContain('Push day');
  });

  it('thanks only for an answer that was saved', async () => {
    await open();
    db.offline = true;
    await screen.press(button('Not this time'));
    expect(text()).toContain('No connection');
    expect(text()).not.toContain("That's fine");
    db.offline = false;
    await screen.press(button('Not this time'));
    expect(text()).toContain("That's fine. Your plan stays as it is.");
    expect(text()).not.toContain('No connection');
  });

  it('tries a question that could not be saved again', async () => {
    db.offline = true;
    await open();
    expect(text()).toBe('');
    db.offline = false;
    await screen.focus(false);
    await screen.focus(true);
    expect(text()).toContain('Anything to log for food or training?');
  });

  it('dates food for yesterday to a time that closes the question', async () => {
    await open();
    await screen.press(button('Log food'));
    // At 9 am: food dated 9 am yesterday would leave "nothing after 2 PM" open.
    expect(mockAddFoodTo).toHaveBeenCalledWith(new Date(2026, 11, 29, 12), { hour: 18 });
  });

  it('keeps no words about food once the quiet hours start', async () => {
    await open();
    await screen.press(button('Nothing to add'));
    expect(text()).toContain('planned fast');
    db.quiet = true;
    await screen.focus(false);
    await screen.focus(true);
    expect(text()).not.toContain('planned fast');
    expect(text()).toContain('Push day');
  });
});
