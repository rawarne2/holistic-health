import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

const ID = '7d3f5f5e-3f7c-4b63-9a4e-0d6e0a4b7c11';
const row = {
  id: ID,
  owner_id: null as string | null,
  name: 'barbell bench press',
  equipment: 'barbell' as string | null,
  main_muscle: 'mid_chest' as string | null,
  secondary_muscles: ['front_delts', 'triceps_lateral_head'],
  instruction_steps: ['Lie flat on a bench.', 'Lower the bar.'],
};
let mockAnswer: { data: typeof row | null; error: { message: string } | null };
const mockAsked: string[] = [];
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (_: string, id: string) => ({
          maybeSingle: async () => {
            mockAsked.push(id);
            return mockAnswer;
          },
        }),
      }),
    }),
  },
}));

const { ExerciseDetailsView } = jest.requireActual<typeof import('./exercise-details')>('./exercise-details');

let screen: Screen;
const open = async (answer: Partial<typeof row> | null = {}, id = ID) => {
  mockAnswer = { data: answer && { ...row, ...answer }, error: null };
  screen = await render(<ExerciseDetailsView id={id} />, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) });
};
beforeEach(() => {
  jest.useFakeTimers();
  mockAsked.length = 0;
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('ExerciseDetailsView', () => {
  it('shows muscles, equipment, the steps in order, and where the demo will go', async () => {
    await open();
    expect(text()).toContain('Barbell bench press');
    expect(text()).toContain('Demo coming later');
    expect(text()).toContain('Main muscleMid chest');
    expect(text()).toContain('Also worksFront delts, Triceps lateral head');
    expect(text()).toContain('EquipmentBarbell');
    expect(text()).toContain('1Lie flat on a bench.2Lower the bar.');
  });

  it('leaves out what is not known, and says that your own exercise has no steps', async () => {
    await open({ owner_id: 'me', equipment: null, main_muscle: null, secondary_muscles: [], instruction_steps: [] });
    expect(text()).not.toContain('Main muscle');
    expect(text()).not.toContain('Also works');
    expect(text()).not.toContain('Equipment');
    expect(text()).toContain('You added this exercise, so it has no written steps.');
  });

  it('says when a library exercise has no steps', async () => {
    await open({ instruction_steps: [] });
    expect(text()).toContain('No written steps for this one yet.');
  });

  it('says when the exercise is gone, and does not ask for an id that is not one', async () => {
    await open(null);
    expect(text()).toBe('This exercise is no longer here.');
    await screen.close();
    mockAsked.length = 0;
    await open({}, 'nonsense');
    expect(text()).toBe('This exercise is no longer here.');
    expect(mockAsked).toEqual([]);
  });

  it('offers to try again when it cannot be loaded', async () => {
    mockAnswer = { data: null, error: { message: 'offline' } };
    screen = await render(<ExerciseDetailsView id={ID} />, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) });
    expect(text()).toBe('offline');
    mockAnswer = { data: row, error: null };
    await screen.press(button('Try again'));
    expect(text()).toContain('Barbell bench press');
  });
});
