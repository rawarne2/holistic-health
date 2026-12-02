import { z } from "zod";

import type { MatchRule, RpcClient } from "./match";
import { ALL_MUSCLE_IDS, type MuscleId } from "./muscles";

export const EXERCISE_KINDS = ["weight_reps", "bodyweight", "hold", "cardio"] as const;
export type ExerciseKind = (typeof EXERCISE_KINDS)[number];

const MuscleIdSchema = z.enum(ALL_MUSCLE_IDS as readonly [MuscleId, ...MuscleId[]]);

/** An exercise as `search_exercises` and `recent_exercises` return it. */
export const ExerciseSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(EXERCISE_KINDS),
  equipment: z.string().nullable(),
  body_part: z.string().nullable(),
  main_muscle: MuscleIdSchema.nullable(),
  secondary_muscles: z.array(MuscleIdSchema),
  is_mine: z.boolean(),
});
export type Exercise = z.infer<typeof ExerciseSchema>;

/** A library exercise offered for an AI exercise, with its match score. */
export const ExerciseCandidateSchema = ExerciseSchema.extend({ score: z.number() });
export type ExerciseCandidate = z.infer<typeof ExerciseCandidateSchema>;

/** One row of `match_exercises`: a candidate for the exercise at `item_index`; rank 1 is the best. */
export const ExerciseMatchRowSchema = ExerciseCandidateSchema.extend({
  item_index: z.number().int().nonnegative(),
  rank: z.number().int().positive(),
});
export type ExerciseMatchRow = z.infer<typeof ExerciseMatchRowSchema>;

/** When a candidate is preselected for an AI exercise. */
export const EXERCISE_MATCH_RULE: MatchRule = { minScore: 0.6, minLead: 0.08 };

/** Candidates shown per AI exercise. */
export const EXERCISE_CHOICES = 4;

/** The candidate to preselect, or null for "a new exercise": the best, if its score reaches `minScore` and it leads the next by `minLead`. */
export function chooseExercise(candidates: ExerciseCandidate[], rule: MatchRule = EXERCISE_MATCH_RULE): ExerciseCandidate | null {
  const [best, next] = candidates;
  if (!best || best.score < rule.minScore) return null;
  return !next || best.score - next.score >= rule.minLead ? best : null;
}

/** `match_exercises` rows as one candidate list per item, best first. Rows for unknown items are dropped. */
export function groupExerciseRows(rows: ExerciseMatchRow[], count: number): ExerciseCandidate[][] {
  const groups: ExerciseMatchRow[][] = Array.from({ length: count }, () => []);
  for (const row of rows) groups[row.item_index]?.push(row);
  return groups.map((group) =>
    group
      .sort((a, b) => a.rank - b.rank)
      .map((row) => {
        const { item_index: _index, rank: _rank, ...rest } = row;
        return rest;
      }),
  );
}

/** Candidates for each exercise's search terms and equipment, in one `match_exercises` call: `perItem` each (the database's default if left out). */
export async function matchExercisesVia(
  client: RpcClient,
  items: { search_terms: string[]; equipment: string | null }[],
  perItem?: number,
): Promise<ExerciseCandidate[][]> {
  if (items.length === 0) return [];
  const { data, error } = await client.rpc("match_exercises", perItem === undefined ? { items } : { items, per_item: perItem });
  if (error) throw new Error(error.message);
  return groupExerciseRows(ExerciseMatchRowSchema.array().parse(data ?? []), items.length);
}
