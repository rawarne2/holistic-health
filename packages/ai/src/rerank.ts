import { z } from "zod";
import type { TokenUsage } from "./pricing";
import { UnusableAnswerError } from "./spent";

/** How many database candidates per item the model chooses from. */
export const RERANK_MAX_CANDIDATES = 10;

/** A database food offered for an item. A full match candidate fits this shape too. */
export type RerankCandidate = { id: string; name: string; detail: string | null; brand: string | null; kcal_per_100: number };

/** One meal item as the AI described it, with its database candidates, best score first. */
export type RerankItem = {
  name: string;
  detail: string | null;
  brand: string | null;
  quantity: number;
  unit: string;
  grams: number | null;
  candidates: RerankCandidate[];
};

/** `picks[i]` is the chosen candidate's id for item i, or null for "none fits; estimate it". */
export type RerankResult = { picks: (string | null)[]; model: string; usage: TokenUsage };

/** Every provider (Gemini, Claude) is used through this one shape. */
export type RerankProvider = (items: RerankItem[]) => Promise<RerankResult>;

export type RerankFailureReason = "refusal" | "truncated" | "unparseable";

/** The model answered, but not with picks we can use. */
export class RerankFailedError extends UnusableAnswerError {
  constructor(readonly reason: RerankFailureReason) {
    super(`Re-rank failed: ${reason}`);
    this.name = "RerankFailedError";
  }
}

/**
 * What the model returns: for each item number in the prompt, the number of the candidate that
 * fits, or null. Numbers instead of database ids keep the prompt short and leave nothing to mistype.
 */
export const RerankAnswerSchema = z.object({
  items: z.array(
    z.object({
      item: z.number().int().describe("The item number from the list."),
      pick: z.number().int().nullable().describe("The number of the candidate that fits, or null if none fits."),
    }),
  ),
});

const offered = (item: RerankItem) => item.candidates.slice(0, RERANK_MAX_CANDIDATES);

/** True when at least one item has a candidate to choose, so a re-rank call is worth making. */
export const hasCandidates = (items: RerankItem[]) => items.some((item) => item.candidates.length > 0);

const portionText = (item: RerankItem) => {
  const grams = item.grams !== null && Number.isFinite(item.grams) && item.grams > 0 ? ` (${Math.round(item.grams)} g)` : "";
  return `${item.quantity} ${item.unit}`.trim() + grams;
};

/**
 * The items as compact text: `Item n: "name", detail, brand X; portion`, then one numbered line per
 * candidate, `name, detail [brand] | kcal per 100 g`. Items with no candidates are left out, and
 * every item keeps its own number so answers map back.
 */
export function rerankPrompt(items: RerankItem[]): string {
  const blocks = items.flatMap((item, index) => {
    const candidates = offered(item);
    if (candidates.length === 0) return [];
    const described = [`"${item.name}"`, item.detail, item.brand ? `brand ${item.brand}` : null].filter(Boolean).join(", ");
    const lines = candidates.map((food, i) => {
      const name = food.detail ? `${food.name}, ${food.detail}` : food.name;
      const brand = food.brand ? ` [${food.brand}]` : "";
      return `  ${i + 1}. ${name}${brand} | ${Math.round(food.kcal_per_100)} kcal`;
    });
    return [`Item ${index + 1}: ${described}; ${portionText(item)}\n${lines.join("\n")}`];
  });
  return `Candidates per item, with calories per 100 g:\n\n${blocks.join("\n\n")}`;
}

/**
 * Checks the model's answer and turns it into one candidate id (or null) per item. A candidate
 * number outside the item's list, an item left unanswered, or an item with no candidates gives null.
 */
export function picksFromAnswer(items: RerankItem[], answer: unknown): (string | null)[] {
  const parsed = RerankAnswerSchema.safeParse(answer);
  if (!parsed.success) throw new RerankFailedError("unparseable");
  const chosen = new Map<number, number | null>();
  for (const entry of parsed.data.items) {
    if (!chosen.has(entry.item)) chosen.set(entry.item, entry.pick);
  }
  return items.map((item, index) => {
    const pick = chosen.get(index + 1);
    if (pick === undefined || pick === null) return null;
    return offered(item)[pick - 1]?.id ?? null;
  });
}
