import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

type Logged = { day: number; main: string; sets: number };
let mockWorkouts: () => Promise<unknown[]>;
jest.mock('@/lib/workouts', () => ({ workoutsBetween: () => mockWorkouts() }));
type MockLink = { label: string; onPress: () => void };
jest.mock('@/components/workout/exercise-choices', () => ({ TextLink: ({ label, onPress }: MockLink) => <button aria-label={label} onClick={onPress} /> }));
jest.mock('@/components/chip', () => ({ Chip: ({ label, onPress }: MockLink) => <button aria-label={label} onClick={onPress} /> }));

const { TrainingWeeksCard } = jest.requireActual<typeof import('./training-weeks-card')>('./training-weeks-card');

/** Days after Monday, December 14, 2026. */
const logged = (...workouts: Logged[]) => async () =>
  workouts.map(({ day, main, sets }) => ({
    started_at: new Date(2026, 11, 14 + day, 18).toISOString(),
    exercises: [{ exercise: { main_muscle: main, secondary_muscles: [] }, sets: Array.from({ length: sets }, () => ({ is_warmup: false })) }],
  }));
const labels = () => [...document.querySelectorAll('button')].map((found) => found.getAttribute('aria-label'));

let screen: Screen;
let client: QueryClient;
const open = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  screen = await render(<TrainingWeeksCard today="2026-12-30" />, { client });
};
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 30, 12), doNotFake: ['queueMicrotask', 'nextTick'] });
  mockWorkouts = logged({ day: 0, main: 'chest', sets: 12 }, { day: 1, main: 'quads', sets: 4 }, { day: 15, main: 'chest', sets: 3 });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('TrainingWeeksCard', () => {
  it('shows the weeks, with this one marked as not over and an empty one as nothing logged', async () => {
    await open();
    expect(text()).toContain('Training by week');
    expect(text()).toContain('This week so far');
    expect(text()).toContain('No workouts logged');
    await screen.press(button('Show each week'));
    expect(text()).toContain('Dec 28 – Jan 3So far: 1 workout3 sets');
    expect(text()).toContain('Dec 21 – 27No workouts loggedDec 14 – 202 workouts16 sets');
  });

  it('shows the sets of a muscle group that was trained', async () => {
    await open();
    expect(labels()).toEqual(['All', 'Chest', 'Quads', 'Show each week']);
    await screen.press(button('Show each week'));
    await screen.press(button('Quads'));
    expect(text()).toContain('Dec 28 – Jan 3So far: 1 workout0 sets');
    expect(text()).toContain('2 workouts4 sets');
  });

  it('goes back to all when the chosen group is no longer in any week', async () => {
    await open();
    await screen.press(button('Quads'));
    mockWorkouts = logged({ day: 0, main: 'chest', sets: 12 }, { day: 15, main: 'chest', sets: 3 });
    await client.invalidateQueries({ queryKey: ['workouts'] });
    await screen.wait(1);
    await screen.press(button('Show each week'));
    expect(labels()).toEqual(['All', 'Chest', 'Hide the weeks']);
    expect(text()).toContain('1 workout12 sets');
  });

  it('lists the most trained groups first, and the rest on request', async () => {
    const mains = ['chest', 'quads', 'lats', 'biceps', 'calves', 'abs', 'neck'];
    mockWorkouts = logged({ day: 0, main: 'chest', sets: 1 }, ...mains.map((main, i) => ({ day: 8, main, sets: 10 - i })));
    await open();
    expect(labels()).toEqual(['All', 'Chest', 'Quads', 'Lats', 'Biceps', 'Calves', 'Show all 7 muscle groups', 'Show each week']);
    await screen.press(button('Show all 7 muscle groups'));
    expect(labels()).toContain('Neck');
  });

  it('is not here until two weeks have a workout', async () => {
    mockWorkouts = logged({ day: 8, main: 'chest', sets: 3 }, { day: 10, main: 'chest', sets: 3 });
    await open();
    expect(text()).toBe('');
  });

  it('is not here when the workouts cannot be loaded, and says nothing', async () => {
    mockWorkouts = async () => {
      throw new Error('offline');
    };
    await open();
    expect(text()).toBe('');
  });
});
