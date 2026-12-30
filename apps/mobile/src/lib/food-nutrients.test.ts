import { beforeEach, expect, it, jest } from '@jest/globals';

import { createFoodWithNutrients } from './food-nutrients';

type Answer = { data: unknown; error: { message: string; code: string } | null };
const mockInsert = jest.fn<(table: string, row: Record<string, unknown>) => Answer>();
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) },
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        const answer = Promise.resolve().then(() => mockInsert(table, row));
        const chain = { select: () => chain, single: () => chain, then: answer.then.bind(answer) };
        return chain;
      },
    }),
  },
}));

const bar = {
  source: 'label',
  name: 'Oat bar',
  detail: null,
  brand: null,
  basis_unit: 'g',
  serving_label: '1 bar',
  serving_amount: 40,
  cooked_kind: 'none',
  kcal_per_100: 400,
  protein_g_per_100: 10,
  carbs_g_per_100: 60,
  fat_g_per_100: 12,
} as const;
const rowsIn = (table: string) => mockInsert.mock.calls.filter(([name]) => name === table).map(([, row]) => row);

beforeEach(() => {
  mockInsert.mockReset().mockReturnValue({ data: { id: 'food-1' }, error: null });
});

it('saves the food, then its vitamins and minerals in their own table', async () => {
  const saved = await createFoodWithNutrients({ ...bar, micronutrients: { iron_mg: 5 } });
  expect(saved).toMatchObject({ food: { id: 'food-1', name: 'Oat bar' }, nutrientsKept: true });
  expect(rowsIn('foods')).toEqual([{ ...bar, owner_id: 'me' }]);
  expect(rowsIn('food_nutrients')).toEqual([{ food_id: 'food-1', per_100: { iron_mg: 5 } }]);
});

it('writes no row when none are known', async () => {
  await expect(createFoodWithNutrients({ ...bar, micronutrients: {} })).resolves.toMatchObject({ nutrientsKept: true });
  expect(rowsIn('food_nutrients')).toEqual([]);
});

it.each([
  ['the app may not write them yet', '42501'],
  ['the table is not there', 'PGRST205'],
])('still saves the food when %s', async (_, code) => {
  mockInsert.mockImplementation((table) =>
    table === 'food_nutrients' ? { data: null, error: { message: 'no', code } } : { data: { id: 'food-1' }, error: null },
  );
  await expect(createFoodWithNutrients({ ...bar, micronutrients: { iron_mg: 5 } })).resolves.toMatchObject({
    food: { id: 'food-1' },
    nutrientsKept: false,
  });
});

it('still saves the food when the connection drops in between', async () => {
  mockInsert.mockImplementation((table) => {
    if (table === 'food_nutrients') throw new Error('Network request failed');
    return { data: { id: 'food-1' }, error: null };
  });
  await expect(createFoodWithNutrients({ ...bar, micronutrients: { iron_mg: 5 } })).resolves.toMatchObject({ nutrientsKept: false });
});

it('fails when the food itself cannot be saved, and then writes nothing else', async () => {
  mockInsert.mockReturnValue({ data: null, error: { message: 'offline', code: '' } });
  await expect(createFoodWithNutrients({ ...bar, micronutrients: { iron_mg: 5 } })).rejects.toThrow('offline');
  expect(rowsIn('food_nutrients')).toEqual([]);
});
