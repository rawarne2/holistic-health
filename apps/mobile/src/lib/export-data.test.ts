import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { exportText } from './export-data';
import { EXPORT_SECTIONS } from './export-logic';

type Asked = { table: string; select: string; owner: [string, string]; after: unknown; order: string; limit: number };

const mockAnswer = jest.fn<(asked: Asked) => { data: unknown; error: { message: string } | null }>();
const mockSession = jest.fn<() => unknown>();

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: mockSession() } }) },
    from: (table: string) => {
      const asked = { table, after: null } as unknown as Asked;
      const query = {
        select: (select: string) => (Object.assign(asked, { select }), query),
        eq: (column: string, value: string) => (Object.assign(asked, { owner: [column, value] }), query),
        gt: (_key: string, after: unknown) => (Object.assign(asked, { after }), query),
        order: (order: string) => (Object.assign(asked, { order }), query),
        limit: async (limit: number) => mockAnswer({ ...asked, limit }),
      };
      return query;
    },
  },
}));

const now = new Date('2026-12-30T17:00:00Z');

beforeEach(() => {
  mockSession.mockReset().mockReturnValue({ user: { id: 'me', email: 'a@example.com', created_at: '2026-11-12T00:00:00Z' } });
  mockAnswer.mockReset().mockReturnValue({ data: [], error: null });
});

describe('exportText', () => {
  it('reads every table, and only your own rows', async () => {
    const file = JSON.parse(await exportText('everything', now));
    const asked = mockAnswer.mock.calls.map(([one]) => one);
    expect(asked.map(({ table }) => table).sort()).toEqual(EXPORT_SECTIONS.map(({ table }) => table).sort());
    for (const { table, owner, order } of asked) {
      const section = EXPORT_SECTIONS.find((one) => one.table === table)!;
      expect(owner).toEqual([section.owner, 'me']);
      expect(order).toBe(section.key);
    }
    expect(file.account.email).toBe('a@example.com');
  });

  it('goes on to the next page', async () => {
    mockAnswer.mockImplementation(({ table, after }) => ({
      data: table !== 'body_weights' ? [] : after === null ? [{ id: 'a', day: '2026-12-01', weight_kg: 75 }] : after === 'a' ? [{ id: 'b', day: '2026-12-02', weight_kg: 76 }] : [],
      error: null,
    }));
    expect((await exportText('body-weight', now)).trim().split('\r\n')).toHaveLength(3);
  });

  it('reads only what a spreadsheet needs', async () => {
    await exportText('food', now);
    expect(mockAnswer.mock.calls.map(([{ table }]) => table).sort()).toEqual(['meal_items', 'meal_logs']);
  });

  it('makes a spreadsheet of runs from the runs alone', async () => {
    const file = await exportText('runs', now);
    expect(mockAnswer.mock.calls.map(([{ table }]) => table)).toEqual(['runs']);
    expect(file).toContain('pace_per_mi');
  });

  it('makes no file when a table cannot be read', async () => {
    mockAnswer.mockImplementation(({ table }) => (table === 'check_ins' ? { data: null, error: { message: 'offline' } } : { data: [], error: null }));
    await expect(exportText('everything', now)).rejects.toThrow('offline');
  });

  it('asks you to sign in when nobody is', async () => {
    mockSession.mockReturnValue(null);
    await expect(exportText('everything', now)).rejects.toThrow('sign in');
    expect(mockAnswer).not.toHaveBeenCalled();
  });
});
