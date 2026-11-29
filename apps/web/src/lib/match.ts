import { matchFoodsVia, type MatchCandidate } from "@hh/shared";
import type { AuthedUser } from "@/lib/auth";

/** `match_foods` as the signed-in user, so row-level security shows them their own foods. */
export function matchFoods(user: AuthedUser, terms: string[][]): Promise<MatchCandidate[][]> {
  return matchFoodsVia(user.supabase, terms);
}
