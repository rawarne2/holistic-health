import { matchExercisesVia, matchFoodsVia, type ExerciseCandidate, type MatchCandidate } from "@hh/shared";
import type { AuthedUser } from "@/lib/auth";

/** `match_foods` as the signed-in user, so row-level security shows them their own foods. */
export function matchFoods(user: AuthedUser, terms: string[][], perItem?: number): Promise<MatchCandidate[][]> {
  return matchFoodsVia(user.supabase, terms, perItem);
}

/** `match_exercises` as the signed-in user, so row-level security shows them their own exercises too. */
export function matchExercises(
  user: AuthedUser,
  items: { search_terms: string[]; equipment: string | null }[],
  perItem?: number,
): Promise<ExerciseCandidate[][]> {
  return matchExercisesVia(user.supabase, items, perItem);
}
