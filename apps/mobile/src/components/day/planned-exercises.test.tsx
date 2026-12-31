import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { PlanExercise } from '@hh/shared';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

type MockLink = { label: string; onPress: () => void };
jest.mock('@/components/workout/exercise-choices', () => ({ TextLink: ({ label, onPress }: MockLink) => <button aria-label={label} onClick={onPress} /> }));

const { PlannedExercises } = jest.requireActual<typeof import('./planned-exercises')>('./planned-exercises');

const { router } = jest.requireMock<typeof import('expo-router')>('expo-router');

const planned = (name: string, extra: Partial<PlanExercise> = {}): PlanExercise => ({
  exercise: { id: `id of ${name}`, name, kind: 'weight_reps', equipment: null, body_part: null, main_muscle: 'chest', secondary_muscles: [], is_mine: false },
  sets: 3,
  reps_min: 8,
  reps_max: 12,
  ...extra,
});
const labels = () => [...document.querySelectorAll('button')].map((found) => found.getAttribute('aria-label'));

let screen: Screen;
const open = async (exercises: PlanExercise[]) => {
  screen = await render(<PlannedExercises exercises={exercises} />, { client: new QueryClient() });
};
beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(router.navigate).mockClear();
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('PlannedExercises', () => {
  it('shows each exercise with its sets and reps, and says them in words', async () => {
    const plank = planned('plank', { reps_min: null, reps_max: null });
    plank.exercise.kind = 'hold';
    await open([planned('bench press'), plank]);
    expect(text()).toBe('Bench press3 x 8 to 12Plank3 sets');
    expect(labels()).toEqual(['Bench press, 3 sets of 8 to 12 reps', 'Plank, 3 sets']);
  });

  it('opens the details of the one that is tapped', async () => {
    await open([planned('bench press'), planned('dip')]);
    await screen.press(button('Dip, 3 sets of 8 to 12 reps'));
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/exercise', params: { id: 'id of dip' } });
  });

  it('keeps a long workout short until asked for the rest', async () => {
    await open(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => planned(name)));
    expect(labels()).toHaveLength(6);
    await screen.press(button('Show all 7 exercises'));
    expect(text()).toContain('G3 x 8 to 12');
    await screen.press(button('Show fewer'));
    expect(text()).not.toContain('G3 x');
  });

  it('does not hide just one', async () => {
    await open(['a', 'b', 'c', 'd', 'e', 'f'].map((name) => planned(name)));
    expect(labels()).toHaveLength(6);
    expect(text()).toContain('F3 x');
  });

  it('may hold the same exercise twice', async () => {
    await open([planned('a'), planned('a', { sets: 1, reps_min: 5, reps_max: 5 })]);
    expect(text()).toBe('A3 x 8 to 12A1 x 5');
  });
});
