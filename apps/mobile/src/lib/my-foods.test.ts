import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { createFood, deleteFood, updateFood, type NewFood } from './my-foods';

type Answer = { data: unknown; error: { message: string; code: string } | null };
const mockRpc = jest.fn<(name: string, args: Record<string, unknown>) => Answer>();
const mockInsert = jest.fn<(table: string, row: Record<string, unknown>) => Answer>();
const mockDelete = jest.fn<(table: string, id: string) => Answer>();
let mockSession: { user: { id: string } } | null = null;
const mockRemove = jest.fn<(paths: string[]) => { error: { message: string } | null }>();
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: mockSession } }) },
    rpc: async (name: string, args: Record<string, unknown>) => mockRpc(name, args),
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        const answer = Promise.resolve().then(() => mockInsert(table, row));
        const chain = { select: () => chain, single: () => chain, then: answer.then.bind(answer) };
        return chain;
      },
      delete: () => ({ eq: async (_: string, id: string) => mockDelete(table, id) }),
    }),
    storage: { from: () => ({ remove: async (paths: string[]) => mockRemove(paths) }) },
  },
}));

const oatBar = {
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
const bar = { ...oatBar, source: 'label', barcode: '0012345678905' } as const;
const withIron: NewFood = { ...bar, micronutrients: { iron_mg: 5 } };
const fails = (message: string, code = ''): Answer => ({ data: null, error: { message, code } });
const NOT_THERE = fails('Could not find the function', 'PGRST202');
const rowsIn = (table: string) => mockInsert.mock.calls.filter(([name]) => name === table).map(([, row]) => row);

beforeEach(() => {
  mockSession = { user: { id: 'me' } };
  mockRpc.mockReset().mockReturnValue({ data: 'food-1', error: null });
  mockInsert.mockReset().mockReturnValue({ data: { id: 'food-1' }, error: null });
  mockDelete.mockReset().mockReturnValue({ data: null, error: null });
  mockRemove.mockReset().mockReturnValue({ error: null });
});

describe('createFood', () => {
  it('saves the food with everything that belongs to it in one call', async () => {
    const saved = await createFood(withIron);
    expect(saved).toMatchObject({ food: { id: 'food-1', name: 'Oat bar', source: 'label', is_mine: true }, nutrientsKept: true });
    expect(mockRpc.mock.calls).toEqual([['save_food', { p_food_id: null, p_food: bar, p_micronutrients: { iron_mg: 5 } }]]);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('writes nothing more when that call fails', async () => {
    mockRpc.mockReturnValue(fails('offline'));
    await expect(createFood(withIron)).rejects.toThrow('offline');
    expect(mockInsert).not.toHaveBeenCalled();
  });

  describe('without the function in the database', () => {
    beforeEach(() => {
      mockRpc.mockReturnValue(NOT_THERE);
    });

    it('saves the food, its portion, then its vitamins and minerals', async () => {
      await expect(createFood(withIron)).resolves.toMatchObject({ food: { id: 'food-1' }, nutrientsKept: true });
      expect(rowsIn('foods')).toEqual([{ ...bar, owner_id: 'me' }]);
      expect(rowsIn('food_portions')).toEqual([{ food_id: 'food-1', label: '1 bar', amount: 40 }]);
      expect(rowsIn('food_nutrients')).toEqual([{ food_id: 'food-1', per_100: { iron_mg: 5 } }]);
    });

    it('writes no nutrients when none are known', async () => {
      await expect(createFood({ ...bar, micronutrients: {} })).resolves.toMatchObject({ nutrientsKept: true });
      expect(rowsIn('food_nutrients')).toEqual([]);
    });

    it.each(['food_portions', 'food_nutrients'])('does not ask to save again once the food is there, whatever happens to %s', async (table) => {
      const nutrientsKept = table !== 'food_nutrients';
      mockInsert.mockImplementation((name) => (name === table ? fails('no', '42501') : { data: { id: 'food-1' }, error: null }));
      await expect(createFood(withIron)).resolves.toMatchObject({ food: { id: 'food-1' }, nutrientsKept });
      mockInsert.mockImplementation((name) => {
        if (name === table) throw new Error('Network request failed');
        return { data: { id: 'food-1' }, error: null };
      });
      await expect(createFood(withIron)).resolves.toMatchObject({ food: { id: 'food-1' }, nutrientsKept });
    });

    it('fails when the food itself cannot be saved, and then writes nothing else', async () => {
      mockInsert.mockReturnValue(fails('offline'));
      await expect(createFood(withIron)).rejects.toThrow('offline');
      expect(mockInsert).toHaveBeenCalledTimes(1);
    });
  });
});

describe('updateFood', () => {
  const food = { ...oatBar, id: 'food-1', source: 'label', label_photo_path: 'me/food-1.jpg', is_mine: true, times_logged: 3, last_logged_at: null } as const;
  const values = { ...oatBar, name: 'Oat bar, honey', micronutrients: {} };

  it('saves over the food, and gives it as it is now', async () => {
    await expect(updateFood(food, values)).resolves.toEqual({ ...food, name: 'Oat bar, honey' });
    expect(mockRpc.mock.lastCall).toEqual(['save_food', { p_food_id: 'food-1', p_food: { ...oatBar, name: 'Oat bar, honey' }, p_micronutrients: {} }]);
  });

  it('says so when the database cannot do it yet, or the food is gone', async () => {
    mockRpc.mockReturnValue(NOT_THERE);
    await expect(updateFood(food, values)).rejects.toThrow('Foods cannot be changed yet. Nothing was saved.');
    mockRpc.mockReturnValue(fails('Food not found', 'P0002'));
    await expect(updateFood(food, values)).rejects.toThrow('This food is no longer in your foods.');
    expect(mockInsert).not.toHaveBeenCalled();
  });
});

describe('deleteFood', () => {
  const food = { id: 'food-1', label_photo_path: 'me/food-1.jpg' };

  it('deletes the food, then its photo', async () => {
    await expect(deleteFood(food)).resolves.toEqual({ photoRemoved: true });
    expect(mockDelete.mock.calls).toEqual([['foods', 'food-1']]);
    expect(mockRemove.mock.calls).toEqual([[['me/food-1.jpg']]]);
  });

  it('has no photo to remove for a food without one', async () => {
    await expect(deleteFood({ ...food, label_photo_path: null })).resolves.toEqual({ photoRemoved: true });
    expect(mockRemove).not.toHaveBeenCalled();
  });

  it('keeps the photo when the food could not be deleted', async () => {
    mockDelete.mockReturnValue(fails('offline'));
    await expect(deleteFood(food)).rejects.toThrow('offline');
    expect(mockRemove).not.toHaveBeenCalled();
  });

  it('deletes nothing without a sign-in, when the database would find no food and not say why', async () => {
    mockSession = null;
    await expect(deleteFood(food)).rejects.toThrow('Please sign in again.');
    expect(mockDelete).not.toHaveBeenCalled();
    expect(mockRemove).not.toHaveBeenCalled();
  });

  it('says when the photo is still there', async () => {
    mockRemove.mockReturnValueOnce({ error: { message: 'no' } });
    await expect(deleteFood(food)).resolves.toEqual({ photoRemoved: false });
    mockRemove.mockImplementationOnce(() => {
      throw new Error('Network request failed');
    });
    await expect(deleteFood(food)).resolves.toEqual({ photoRemoved: false });
  });
});
