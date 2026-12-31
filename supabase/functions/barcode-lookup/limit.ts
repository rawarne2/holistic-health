// Whether a lookup may go to Open Food Facts. The counting is in the database, in reserve_barcode_lookup. No imports and
// no Deno globals, as in off.ts: packages/shared/src/barcode-limit.test.ts tests it.

/** What this needs of the admin client: only the service role may call these database functions. */
export type Database = {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
};

/**
 * How many lookups one person may send to Open Food Facts in any 24 hours, far above a day of new products. Products
 * already saved, and barcodes it did not know in the last 7 days, are answered without it and never count.
 */
export const LOOKUPS_A_DAY = 100;

/** What the API, or Postgres itself, answers when a function is not in the database (yet). */
const NO_FUNCTION = ["PGRST202", "42883"];
const isMissing = (error: { code?: string }) => NO_FUNCTION.includes(error.code ?? "");

/** "ask", with the lookup counted, or what to answer instead. A lookup that cannot be counted is not made. */
export async function mayAsk(db: Database, userId: string | undefined, barcode: string): Promise<"ask" | "not_found" | "unavailable"> {
  if (!userId) return "unavailable";
  const { data, error } = await db.rpc("reserve_barcode_lookup", { p_user: userId, p_barcode: barcode, p_limit: LOOKUPS_A_DAY });
  if (error) {
    if (isMissing(error)) return "ask";
    console.error(`Counting a barcode lookup failed: ${error.message}`);
    return "unavailable";
  }
  if (data === "ask") return "ask";
  return data === "missed" ? "not_found" : "unavailable";
}

/** Remembers that Open Food Facts has nothing to use for a barcode. Without it, the next scan only asks again. */
export async function rememberMiss(db: Database, barcode: string): Promise<void> {
  const { error } = await db.rpc("remember_barcode_miss", { p_barcode: barcode });
  if (error && !isMissing(error)) console.error(`Remembering a barcode that was not found failed: ${error.message}`);
}
