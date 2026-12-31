import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { button, render, text, type Screen } from '@/test/render';

import type { Meal } from '@/lib/meals';

let mockQuiet = false;
jest.mock('@/lib/quiet-hours', () => ({ inQuietHours: async () => mockQuiet }));
/** While set, no table answers. */
let mockWaiting: Promise<void> | null = null;
/** What each table answers. */
let mockTables: Record<string, { data: unknown[] | null; error: { message: string; code: string } | null }> = {};
jest.mock('@/lib/supabase', () => {
  const query = (table: string) => {
    const answer = Promise.resolve(mockWaiting).then(() => mockTables[table]);
    const chain = { select: () => chain, in: () => chain, gte: () => chain, lt: () => chain, order: () => chain, then: answer.then.bind(answer) };
    return chain;
  };
  return { supabase: { from: query } };
});

/** What the sheet was opened with. */
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
Object.assign(jest.requireMock<object>('expo-router'), { useLocalSearchParams: () => mockParams, router: { push: mockPush, back: () => undefined } });
jest.mock('@/components/workout/exercise-choices', () => ({
  TextLink: ({ label, onPress }: { label: string; onPress: () => void }) => <button onClick={onPress}>{label}</button>,
}));

const { NutrientsLink } = jest.requireActual<typeof import('./nutrients-link')>('./nutrients-link');
const { default: NutrientsScreen } = jest.requireActual<typeof import('@/app/nutrients')>('@/app/nutrients');

const item = (food_id: string | null, amount: number) => ({
  id: `item-${food_id}`,
  food_id,
  position: 0,
  name: 'Food',
  detail: null,
  brand: null,
  amount,
  basis_unit: 'g',
  portion_label: null,
  kcal: 100,
  protein_g: 1,
  carbs_g: 1,
  fat_g: 1,
  numbers_from: 'database',
  entered_as: 'as_sold',
  cooked_kind: null,
  is_generic: false,
});
const MEALS = [{ id: 'meal', eaten_at: '2026-12-30T12:00:00Z', meal_type: 'lunch', meal_items: [item('egg', 200), item('bar', 40)] }] as Meal[];
const food = (id: string, more = {}) => ({ id, basis_unit: 'g', fiber_g_per_100: null, sat_fat_g_per_100: null, sodium_mg_per_100: null, ...more });

let screen: Screen;
const open = async (element: React.ReactElement) => {
  screen = await render(element, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) });
};
beforeEach(() => {
  mockQuiet = false;
  mockParams = {};
  mockPush.mockReset();
  mockWaiting = null;
  mockTables = {
    meal_logs: { data: MEALS, error: null },
    foods: { data: [food('egg'), food('bar', { fiber_g_per_100: 10 })], error: null },
    food_nutrients: { data: [{ food_id: 'egg', per_100: { iron_mg: 1.8, vitamin_c_mg: 0 } }], error: null },
  };
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

const LINK = 'Vitamins and minerals';
const link = <NutrientsLink day="2026-12-30" meals={MEALS} without={null} />;

it('offers the day’s vitamins and minerals', async () => {
  await open(link);
  expect(text()).toBe(LINK);
});

it('offers nothing in the quiet hours', async () => {
  mockQuiet = true;
  await open(link);
  expect(text()).toBe('');
});

it.each([
  ['the table is not there yet', { data: null, error: { message: 'Could not find the table', code: 'PGRST205' } }],
  ['the table is still empty', { data: [], error: null }],
  ['it cannot be read', { data: null, error: { message: 'Network request failed', code: '' } }],
])('offers nothing, and shows no error, when %s', async (_, answer) => {
  mockTables.food_nutrients = answer;
  await open(link);
  expect(text()).toBe('');
});

describe('when the day changes under it', () => {
  const more = [{ ...MEALS[0]!, id: 'later', meal_items: [item('egg', 200), item('new', 100)] }] as Meal[];
  function Day() {
    const [shown, setShown] = useState({ day: '2026-12-30', meals: MEALS });
    return (
      <>
        <button aria-label="Log a food" onClick={() => setShown({ day: '2026-12-30', meals: more })} />
        <button aria-label="Day before" onClick={() => setShown({ day: '2026-12-29', meals: more })} />
        <NutrientsLink {...shown} without={null} />
      </>
    );
  }
  /** Holds back every answer until the function it returns is called. */
  const hold = () => {
    let answer = () => {};
    mockWaiting = new Promise((resolve) => (answer = resolve));
    return answer;
  };

  it('stays in place while a newly logged food loads', async () => {
    await open(<Day />);
    const answer = hold();
    await screen.press(button('Log a food'));
    expect(text()).toBe(LINK);
    answer();
    await screen.wait(1);
    expect(text()).toBe(LINK);
  });

  it('goes once the new answer is that there are none', async () => {
    await open(<Day />);
    const answer = hold();
    mockTables.food_nutrients = { data: [], error: null };
    await screen.press(button('Log a food'));
    expect(text()).toBe(LINK);
    answer();
    await screen.wait(1);
    expect(text()).toBe('');
  });

  it('does not show for another day until that day is known', async () => {
    await open(<Day />);
    const answer = hold();
    await screen.press(button('Day before'));
    expect(text()).toBe('');
    answer();
    await screen.wait(1);
    expect(text()).toBe(LINK);
  });

  it('stays away in the quiet hours', async () => {
    mockQuiet = true;
    await open(<Day />);
    hold();
    await screen.press(button('Log a food'));
    expect(text()).toBe('');
  });
});

it('shows totals, says which are incomplete, and names what is unknown instead of showing 0', async () => {
  await open(<NutrientsScreen />);
  expect(text()).toContain('Iron3.6 mg · 20%From 1 of 2 foods');
  expect(text()).toContain('Vitamin C0 mg · 0%');
  expect(text()).toContain('Fiber4 g · 14%');
  expect(text()).not.toMatch(/Calcium\d/);
  expect(text()).toMatch(/Unknown, because no food here lists them: .*Calcium/);
  expect(text()).toContain('general figures for adults');
});

it('shows no totals in the quiet hours, also when opened by a link', async () => {
  mockQuiet = true;
  await open(<NutrientsScreen />);
  expect(text()).toContain("There's nothing to show here right now.");
  expect(text()).not.toContain('Iron');
});

it('still opens by a link before the table is there, with what foods themselves hold', async () => {
  mockTables.food_nutrients = { data: null, error: { message: 'Could not find the table', code: 'PGRST205' } };
  await open(<NutrientsScreen />);
  expect(text()).toContain('Fiber4 g · 14%');
  expect(text()).not.toContain('Could not find the table');
});

it('leaves out a meal that was just deleted and can still be brought back, as the day’s totals do', async () => {
  const deleted = { ...MEALS[0]!, id: 'deleted', meal_items: [item('egg', 1000)] };
  mockTables.meal_logs = { data: [...MEALS, deleted], error: null };
  await open(<NutrientsLink day="2026-12-30" meals={MEALS} without="deleted" />);
  await screen.press(document.querySelector('button')!);
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/nutrients', params: { day: '2026-12-30', without: 'deleted' } });
  await screen.close();

  mockParams = { without: 'deleted' };
  await open(<NutrientsScreen />);
  expect(text()).toContain('Iron3.6 mg · 20%From 1 of 2 foods');
});
