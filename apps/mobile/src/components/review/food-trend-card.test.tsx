import { addDaysToKey } from '@hh/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { render, text, type Screen } from '@/test/render';

let mockQuiet: () => Promise<boolean>;
let mockLogged: number[];
const mockAsked = jest.fn();
jest.mock('@/lib/quiet-hours', () => ({ inQuietHours: () => mockQuiet() }));
jest.mock('@/lib/targets', () => ({ targetsQuery: { queryKey: ['targets'], queryFn: async () => [] } }));
jest.mock('@/components/workout/exercise-choices', () => ({ TextLink: ({ label }: { label: string }) => <p>{label}</p> }));
jest.mock('@/components/chip', () => ({ Chip: ({ label }: { label: string }) => <p>{label}</p> }));
jest.mock('@/lib/supabase', () => {
  const query: Record<string, unknown> = {};
  for (const step of ['select', 'gte', 'lt', 'order']) query[step] = () => query;
  query.range = async () => {
    mockAsked();
    const data = mockLogged.map((day) => ({
      eaten_at: new Date(2026, 11, 7 + day, 12).toISOString(),
      meal_items: [{ kcal: 2000, protein_g: 100, carbs_g: 200, fat_g: 70 }],
    }));
    return { data, error: null };
  };
  return { supabase: { from: () => query } };
});

const { FoodTrendCard } = jest.requireActual<typeof import('./food-trend-card')>('./food-trend-card');

let screen: Screen;
const open = async () => {
  screen = await render(<FoodTrendCard newest={addDaysToKey('2026-12-28', -7)} />, { client: new QueryClient() });
};
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 30, 12), doNotFake: ['queueMicrotask', 'nextTick'] });
  mockAsked.mockClear();
  mockQuiet = async () => false;
  // Days after December 7: three in that week, one in the next, four in the last.
  mockLogged = [0, 1, 2, 8, 14, 15, 16, 17];
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('FoodTrendCard', () => {
  it('shows the weeks and how many days they rest on', async () => {
    await open();
    expect(text()).toContain('Food over time');
    expect(text()).toContain('over the 3 to 4 days with food logged');
    expect(text()).toContain('Fewer than 3 days logged');
    expect(text()).not.toContain('Your target');
  });

  it('says what it waits for while there is too little', async () => {
    mockLogged = [14, 15, 16];
    await open();
    expect(text()).toContain('Your weekly averages show here once 2 weeks have food logged on 3 days or more.');
  });

  it('is not here in the quiet hours, nor when they cannot be told, and asks for no food', async () => {
    mockQuiet = async () => true;
    await open();
    expect(text()).toBe('');
    await screen.close();
    mockQuiet = async () => {
      throw new Error('offline');
    };
    await open();
    expect(text()).toBe('');
    expect(mockAsked).not.toHaveBeenCalled();
  });
});
