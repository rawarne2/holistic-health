/** The most rows the API returns at once. */
const PAGE = 1000;

type Page = { data: unknown[] | null; error: { message: string } | null };

/**
 * Every row of a query, a page at a time. `page` runs it for rows `from` to `to`, both included, and must sort by
 * something unique, or a row can fall between two pages.
 */
export async function allRows(page: (from: number, to: number) => PromiseLike<Page>): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return rows;
  }
}
