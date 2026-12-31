import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { emptyWeek, NO_EXTRAS, type LoggedForPlan, type PlanSession, type TrainingPlan } from '@hh/shared';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

jest.mock('@/ctx/workout', () => ({ newWorkoutKey: () => 'key', useWorkout: () => ({ workout: { exercises: [] }, dispatch: () => undefined }) }));
jest.mock('@/lib/plan', () => ({ planQuery: { queryKey: ['plan'] } }));
jest.mock('@/lib/workouts', () => ({ lastSets: async () => new Map() }));
type MockLink = { label: string; onPress: () => void };
jest.mock('@/components/workout/exercise-choices', () => ({ TextLink: ({ label, onPress }: MockLink) => <button aria-label={label} onClick={onPress} /> }));
jest.mock('@/components/chip', () => ({ Chip: () => null }));
Object.assign(jest.requireMock<object>('expo-router'), { useNavigation: () => ({ isFocused: () => true }) });

const { router } = jest.requireMock<typeof import('expo-router')>('expo-router');
const { PlanCards } = jest.requireActual<typeof import('./plan-cards')>('./plan-cards');

const push: PlanSession = {
  key: 'push',
  kind: 'workout',
  name: 'Push day',
  distance: null,
  distance_unit: 'mi',
  exercises: [
    {
      exercise: { id: 'bench', name: 'bench press', kind: 'weight_reps', equipment: null, body_part: null, main_muscle: 'chest', secondary_muscles: [], is_mine: false },
      sets: 3,
      reps_min: 8,
      reps_max: 12,
    },
  ],
};
const easyRun: PlanSession = { key: 'easy', kind: 'run', name: 'Easy run', distance: 5, distance_unit: 'mi', exercises: [] };
const DAY = '2026-12-30'; // a Wednesday
const planOf = (session: PlanSession): TrainingPlan => ({
  versions: [{ effective_from: '2026-12-01', days: emptyWeek().map((day, i) => (i === 2 ? [session] : day)) }],
  changes: [],
});

let screen: Screen;
const open = async (today: boolean, session = push, logged: LoggedForPlan[] = []) => {
  screen = await render(<PlanCards day={DAY} plan={planOf(session)} logged={logged} today={today} />, { client: new QueryClient() });
};
beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('PlanCards', () => {
  it("lists what is in today's workout above Start", async () => {
    await open(true);
    expect(text()).toBe('Push day1 exerciseBench press3 x 8 to 12');
    expect(button('Bench press, 3 sets of 8 to 12 reps').compareDocumentPosition(button('Start')) & 4).toBe(4);
  });

  it('opens a planned run to be logged, and is gone once a run has closed it', async () => {
    await open(true, easyRun);
    await screen.press(button('Log run'));
    expect(router.navigate).toHaveBeenLastCalledWith({ pathname: '/run-edit', params: { date: DAY, plannedKey: 'easy' } });
    await screen.close();
    await open(true, easyRun, [{ name: null, cardioOnly: false, run: { meters: 3000 } }]);
    expect(text()).toBe('');
  });

  it('shows what a dated plan says about a run, and only what is there', async () => {
    const extras = { ...NO_EXTRAS, effort_low: 7, effort_high: 8, steps: '3 x 5 min hard', reason: 'First hard run', start_time: '06:30' };
    await open(true, { ...easyRun, extras });
    expect(text()).toBe('Easy run5 mi6:30 AM · Effort 7 to 8 of 103 x 5 min hardWhy: First hard run');
    await screen.close();
    await open(true, { ...easyRun, extras: NO_EXTRAS });
    expect(text()).toBe('Easy run5 mi');
  });

  it('keeps leg day open after a run', async () => {
    await open(true, push, [{ name: null, cardioOnly: false, run: { meters: 3000 } }]);
    expect(text()).toContain('Push day');
  });

  it('keeps a past day to one quiet line', async () => {
    await open(false);
    expect(text()).toBe('Planned: Push day · 1 exercise');
  });
});
