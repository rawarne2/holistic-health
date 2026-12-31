import type { TrayItem } from '@hh/shared';
import { beforeEach, expect, it, jest } from '@jest/globals';

import { recentUnmatchedItems, saveMeal } from './meals';

type Saved = { p_items: { food_id: string | null; kcal: number }[] };
type Answer = { data: unknown; error: { message: string; code: string } | null };
/** The foods in the database. A meal with any other is refused, as its policy does. */
const mockFoods = new Set<string>();
const mockSave = jest.fn<(args: Saved) => Answer>();
const mockLogged = [
  { name: 'Curry', numbers_from: 'estimate' },
  { name: 'Oat bar', numbers_from: 'label' },
].map((row) => ({
  ...row, food_id: null, detail: null, brand: null, amount: 40, basis_unit: 'g', portion_label: null, kcal: 160, protein_g: 4, carbs_g: 24,
  fat_g: 5, entered_as: 'as_sold', cooked_kind: null, is_generic: false, created_at: '2026-12-30T12:00:00+00:00',
}));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: async (_: string, args: Saved) => mockSave(args),
    from: (table: string) => {
      let rows: Record<string, unknown>[] = table === 'foods' ? [...mockFoods].map((id) => ({ id })) : mockLogged;
      const keep = (test: (row: Record<string, unknown>) => boolean) => ((rows = rows.filter(test)), chain);
      const chain: Record<string, unknown> = {
        select: () => chain,
        order: () => chain,
        limit: () => chain,
        is: (column: string, value: unknown) => keep((row) => row[column] === value),
        eq: (column: string, value: unknown) => keep((row) => row[column] === value),
        in: (column: string, values: unknown[]) => keep((row) => values.includes(row[column])),
        then: (resolve: (value: unknown) => void) => resolve({ data: rows, error: null }),
      };
      return chain;
    },
  },
}));

const item = (foodId: string | null): TrayItem => ({
  key: `${foodId}`,
  foodId,
  name: 'Oat bar',
  detail: null,
  brand: null,
  basisUnit: 'g',
  per100: { kcal_per_100: 400, protein_g_per_100: 10, carbs_g_per_100: 60, fat_g_per_100: 12 },
  amount: 40,
  portionLabel: '1 bar',
  numbersFrom: 'label',
});
const save = (...foods: (string | null)[]) => saveMeal({ mealId: null, eatenAt: new Date(2026, 11, 30), mealType: 'snack', items: foods.map(item) });

beforeEach(() => {
  mockFoods.clear();
  mockFoods.add('kept');
  mockSave.mockReset().mockImplementation(({ p_items }) =>
    p_items.every(({ food_id }) => food_id === null || mockFoods.has(food_id))
      ? { data: 'meal-1', error: null }
      : { data: null, error: { message: 'new row violates row-level security policy for table "meal_items"', code: '42501' } },
  );
});

it('logs what was in the tray with its own numbers when its food was deleted since', async () => {
  await expect(save('kept', 'deleted', null)).resolves.toBe('meal-1');
  expect(mockSave.mock.lastCall![0].p_items).toMatchObject([
    { food_id: 'kept', kcal: 160 },
    { food_id: null, kcal: 160 },
    { food_id: null, kcal: 160 },
  ]);
});

it('does not try again when every food is there', async () => {
  mockSave.mockReturnValue({ data: null, error: { message: 'permission denied', code: '42501' } });
  await expect(save('kept')).rejects.toThrow('permission denied');
  expect(mockSave).toHaveBeenCalledTimes(1);
});

it('keeps every tie when the save was refused for another reason, such as a sign-in that lapsed for a moment', async () => {
  // Without a sign-in no food can be seen, not even a shared one, and nothing says so.
  mockFoods.clear();
  mockSave.mockReturnValueOnce({ data: null, error: { message: 'permission denied for function save_meal', code: '42501' } }).mockReturnValue({ data: 'meal-1', error: null });
  await expect(save('kept')).rejects.toThrow('permission denied');
  expect(mockSave).toHaveBeenCalledTimes(1);
});

it('offers estimates again, but not an item whose food you deleted', async () => {
  expect((await recentUnmatchedItems()).map(({ name }) => name)).toEqual(['Curry']);
});
