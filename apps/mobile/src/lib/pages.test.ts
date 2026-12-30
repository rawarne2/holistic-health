import { describe, expect, it } from '@jest/globals';

import { allRows } from './pages';

/** A table of `count` rows, and the ranges that were asked for. */
function table(count: number) {
  const asked: [number, number][] = [];
  const page = async (from: number, to: number) => {
    asked.push([from, to]);
    return { data: Array.from({ length: Math.max(0, Math.min(to + 1, count) - from) }, (_, i) => from + i), error: null };
  };
  return { asked, page };
}

describe('allRows', () => {
  it('takes one query when everything fits on a page', async () => {
    const { asked, page } = table(400);
    expect(await allRows(page)).toHaveLength(400);
    expect(asked).toEqual([[0, 999]]);
  });

  it('goes on past the 1,000 rows the API returns at once', async () => {
    const { asked, page } = table(2300);
    const rows = await allRows(page);
    expect(rows).toHaveLength(2300);
    expect(new Set(rows).size).toBe(2300);
    expect(asked).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('throws what the API says, and shows no half of it', async () => {
    await expect(allRows(async () => ({ data: null, error: { message: 'offline' } }))).rejects.toThrow('offline');
  });
});
