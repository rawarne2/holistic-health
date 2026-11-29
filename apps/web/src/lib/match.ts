import { matchFoodsVia, type MatchCandidate } from "@hh/shared";
import type { AuthedUser } from "@/lib/auth";

/** `match_foods` as the signed-in user, so row-level security shows them their own foods. */
export function matchFoods(user: AuthedUser, terms: string[][], perItem?: number): Promise<MatchCandidate[][]> {
  return matchFoodsVia(user.supabase, terms, perItem);
}
