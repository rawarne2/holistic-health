import { z } from "zod";

import { CaptureDraftSchema, MAX_SEARCH_TERMS, type MealItemDraft } from "./capture";
import { cookedEntryLabel, COOKED_KIND_INFO, dryFromCooked, resolveCookedKind, type EnteredAs } from "./cooked";
import { ExerciseCandidateSchema } from "./exercise";
import { defaultPortion, FoodSchema, PortionSchema, type Portion } from "./food";

/** A database food offered for an AI item: the food, its match score, and its named portions. */
export const MatchCandidateSchema = FoodSchema.extend({
  score: z.number(),
  portions: z.array(PortionSchema),
});
export type MatchCandidate = z.infer<typeof MatchCandidateSchema>;

/** One row of `match_foods`: a candidate for the item at `item_index`; rank 1 is the best. */
export const MatchRowSchema = MatchCandidateSchema.extend({
  item_index: z.number().int().nonnegative(),
  rank: z.number().int().positive(),
});
export type MatchRow = z.infer<typeof MatchRowSchema>;

/**
 * What `POST /api/capture` returns. `matches[i]` are meal item i's candidates, best score first.
 * `picks[i]` is the AI's choice among them (a candidate id), or null for "none fits; estimate it".
 * `picks` is null when the AI choice failed (or a server sent none), and the match rule decides instead.
 */
export const CaptureResponseSchema = z.object({
  draft: CaptureDraftSchema,
  matches: z.array(z.array(MatchCandidateSchema)),
  capture_id: z.string().nullable(),
  picks: z.array(z.string().nullable()).nullable().default(null),
  /** For a workout: `exercise_matches[i]` are exercise i's library candidates, best first. `[]` for a meal. */
  exercise_matches: z.array(z.array(ExerciseCandidateSchema)).default([]),
});
export type CaptureResponse = z.infer<typeof CaptureResponseSchema>;

/** What the app sends `POST /api/rematch` after an answer: the item, in its answered words, and the answer's search terms. */
export const RematchRequestSchema = z.object({
  name: z.string().trim().min(1).max(200),
  detail: z.string().max(500).nullable(),
  brand: z.string().max(200).nullable(),
  quantity: z.number(),
  unit: z.string().max(100),
  grams: z.number().nullable(),
  search_terms: z.array(z.string().trim().min(1).max(200)).min(1).max(MAX_SEARCH_TERMS),
});
export type RematchRequest = z.infer<typeof RematchRequestSchema>;

/**
 * What `POST /api/rematch` returns: the answer's candidates, best score first, and the AI's pick
 * among them (null for "none fits"). `reranked` is false when the AI choice did not run or failed,
 * and the match rule decides instead.
 */
export const RematchResponseSchema = z.object({
  candidates: z.array(MatchCandidateSchema),
  pick: z.string().nullable(),
  reranked: z.boolean(),
});
export type RematchResponse = z.infer<typeof RematchResponseSchema>;

/** `match_foods` rows as one candidate list per item, best first. Rows for unknown items are dropped. */
export function groupMatchRows(rows: MatchRow[], itemCount: number): MatchCandidate[][] {
  const groups: MatchRow[][] = Array.from({ length: itemCount }, () => []);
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

export type MatchRule = { minScore: number; minLead: number };

/** When a candidate is preselected if the AI choice among candidates did not run or failed. */
export const MATCH_RULE: MatchRule = { minScore: 0.6, minLead: 0.05 };

/** Foods this close in calories give the same numbers, so a near tie between them is no reason to hold back. */
const SAME_NUMBERS = 0.1;

/**
 * The candidate to preselect, or null for "show as an estimate": the best one, if its score is at
 * least `minScore` and it leads the next by `minLead` (or the two foods' calories are within 10%).
 */
export function chooseMatch<T extends { score: number; kcal_per_100: number }>(
  candidates: T[],
  rule: MatchRule = MATCH_RULE,
): T | null {
  const [best, next] = candidates;
  if (!best || best.score < rule.minScore) return null;
  if (!next || best.score - next.score >= rule.minLead) return best;
  const larger = Math.max(best.kcal_per_100, next.kcal_per_100);
  const sameNumbers = larger === 0 || Math.abs(best.kcal_per_100 - next.kcal_per_100) <= SAME_NUMBERS * larger;
  return sameNumbers ? best : null;
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const quantityText = (value: number) => String(Math.round(value * 100) / 100);
const positive = (value: number | null) => (value !== null && Number.isFinite(value) && value > 0 ? value : null);

/** Units that are an amount, not a thing to count; "fl" covers "fl oz", "fluid" covers "fluid ounce". */
const WEIGHT_UNITS = new Set([
  "g",
  "gram",
  "kg",
  "kilogram",
  "oz",
  "ounce",
  "lb",
  "pound",
  "ml",
  "milliliter",
  "millilitre",
  "l",
  "liter",
  "litre",
  "fl",
  "fluid",
]);

/** "Slices" -> "slice", "glasses" -> "glass", "boxes" -> "box", "Large" -> "large". */
function singular(word: string): string {
  const lower = word.toLowerCase();
  if (/(ss|x|ch|sh)es$/.test(lower)) return lower.slice(0, -2);
  if (lower.endsWith("s") && !lower.endsWith("ss")) return lower.slice(0, -1);
  return lower;
}

/** The unit's first word, singular and without trailing dots: "fl. oz" -> "fl", "Slices" -> "slice". */
const unitWord = (unit: string) => singular((unit.trim().split(/\s+/)[0] ?? "").replace(/\.+$/, ""));

/** A number ("2", "0.5", "1/2"), a word, or one other mark: "60g (1 bar)" -> "60", "g", "(", "1", "bar", ")". */
const LABEL_TOKENS = /\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?|[a-z]+|[^\sa-z\d]/g;

/**
 * How many of the unit a portion label holds: the number just before the unit's word, past any
 * describing words ("2 large eggs" -> 2, "1/2 cup" -> 0.5, "60 g (1 bar)" -> 1), else 1. A weight
 * ("60 g bar") is never the count.
 */
function countBefore(label: string, word: string): number {
  const tokens = label.toLowerCase().match(LABEL_TOKENS) ?? [];
  let at = tokens.findIndex((token) => /^[a-z]+$/.test(token) && singular(token) === word) - 1;
  if (at < -1) return 1;
  while (at >= 0 && /^[a-z]+$/.test(tokens[at]!) && !WEIGHT_UNITS.has(singular(tokens[at]!))) at -= 1;
  const number = at >= 0 ? /^(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?$/.exec(tokens[at]!) : null;
  if (!number) return 1;
  const count = number[2] ? Number(number[1]) / Number(number[2]) : Number(number[1]);
  return Number.isFinite(count) && count > 0 ? count : 1;
}

/** A named portion whose label has the unit's word ("large" in "1 large"); never for weight units. */
function portionForUnit(portions: Portion[], unit: string): Portion | null {
  const word = unitWord(unit);
  if (word === "" || WEIGHT_UNITS.has(word)) return null;
  return (
    portions.find((portion) => portion.label.toLowerCase().split(/[^a-z]+/).filter(Boolean).map(singular).includes(word)) ??
    null
  );
}

export type CapturePortion = { amount: number; portionLabel: string; enteredAs: EnteredAs };
type ItemSize = Pick<MealItemDraft, "quantity" | "unit" | "grams">;

/**
 * How much of a matched food an AI item is, in the food's own unit, and how to label it.
 * A dry food that cooks (pasta, rice, oats...) is entered cooked: by the cup when the unit is cups,
 * else the eaten grams as cooked weight, else 1 cup; the amount is the dry weight that cooks to it.
 * Any other food uses, in order: a named portion whose label has the unit's word (never for weight
 * or volume units), scaled by the quantity over the portion's own count of that unit ("2 x 0.5 cup" for
 * 1 cup, "2 x 60 g (1 bar)" for 2 bars);
 * the eaten grams; the food's default portion.
 */
export function portionForCapture(food: MatchCandidate, size: ItemSize): CapturePortion {
  const grams = positive(size.grams);
  const quantity = positive(size.quantity);
  const kind = resolveCookedKind(food.cooked_kind, food.name, food.kcal_per_100);

  if (kind) {
    const cups = unitWord(size.unit) === "cup" && quantity ? quantity : grams ? null : 1;
    const cooked = cups !== null ? cups * COOKED_KIND_INFO[kind].cupGrams : grams!;
    const dry = dryFromCooked(kind, cooked);
    const entry = cups !== null ? { cups } : { cookedAmount: cooked };
    return { amount: dry, portionLabel: cookedEntryLabel(kind, entry, dry, food.basis_unit), enteredAs: "cooked" };
  }

  const portion = quantity ? portionForUnit(food.portions, size.unit) : null;
  if (portion && quantity) {
    const times = quantity / countBefore(portion.label, unitWord(size.unit));
    return { amount: round1(times * portion.amount), portionLabel: `${quantityText(times)} x ${portion.label}`, enteredAs: "as_sold" };
  }
  if (grams) {
    return { amount: round1(grams), portionLabel: `${Math.round(grams)} ${food.basis_unit}`, enteredAs: "as_sold" };
  }
  const fallback = defaultPortion(food, food.portions);
  return { amount: fallback.amount, portionLabel: fallback.label, enteredAs: "as_sold" };
}

/**
 * The one Supabase method matching needs, so `apps/web` can pass its Supabase client to
 * `matchFoodsVia` and tests can pass a fake. The app does not match foods itself; it calls the API. If TypeScript rejects passing a Supabase client directly, pass
 * `{ rpc: (fn, args) => supabase.rpc(fn, args) }`.
 */
export type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/** Candidates for each item's search terms, in one `match_foods` call: `perItem` each (the database's default 5 if left out, at most 10). */
export async function matchFoodsVia(client: RpcClient, terms: string[][], perItem?: number): Promise<MatchCandidate[][]> {
  if (terms.length === 0) return [];
  const items = terms.map((search_terms) => ({ search_terms }));
  const { data, error } = await client.rpc("match_foods", perItem === undefined ? { items } : { items, per_item: perItem });
  if (error) throw new Error(error.message);
  return groupMatchRows(MatchRowSchema.array().parse(data ?? []), terms.length);
}
