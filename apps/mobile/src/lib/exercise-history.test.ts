import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { exerciseHistoryQuery } from './exercise-history';

const mockAsked = jest.fn<(table: string) => void>();

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      mockAsked(table);
      const answer = { data: null, error: null };
      const query: Record<string, unknown> = { maybeSingle: async () => answer, range: async () => answer };
      for (const step of ['select', 'eq', 'gte', 'order']) query[step] = () => query;
      return query;
    },
  },
}));

const historyOf = (id: unknown) => exerciseHistoryQuery(id as string).queryFn();

beforeEach(() => {
  mockAsked.mockReset();
});

describe('the history of an exercise', () => {
  // A link can open the screen with anything in it, and the database answers those with an error about its own types.
  it.each([undefined, '', 'bench', ['a', 'b']])('has nothing for %j, without asking the database', async (id) => {
    expect(await historyOf(id)).toBeNull();
    expect(mockAsked).not.toHaveBeenCalled();
  });

  it('asks for one that could exist', async () => {
    expect(await historyOf('0b7a1c6e-52f1-4a55-9a0e-6d1f0f3c2b11')).toBeNull();
    expect(mockAsked.mock.calls.flat().sort()).toEqual(['exercises', 'workouts']);
  });
});
