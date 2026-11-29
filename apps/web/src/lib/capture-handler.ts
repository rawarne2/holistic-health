import { CaptureFailedError, hasCandidates, type CaptureResult, type RerankItem, type RerankResult } from "@hh/ai";
import { CaptureRequestSchema, type CaptureDraft, type CaptureRequest, type MatchCandidate, type MealItemDraft } from "@hh/shared";
import { handleAiRoute, recordAiUsage, type AiRouteDeps } from "@/lib/ai-handler";
import type { AuthedUser } from "@/lib/auth";

export type { UsageRow } from "@/lib/ai-handler";

/** Candidates per item from `match_foods` (its maximum), so the re-rank has a wide list to choose from. */
export const CAPTURE_CANDIDATES = 10;

/** A stored candidate; `picked` marks the one the re-rank chose. */
export type StoredCandidate = MatchCandidate & { picked?: true };

/** A `captures` row as `apps/web` writes it. */
export type CaptureRow = {
  input_text: string | null;
  had_image: boolean;
  model: string;
  draft: CaptureDraft;
  matches: StoredCandidate[][];
};

export type CaptureDeps = AiRouteDeps & {
  parse: (input: CaptureRequest) => Promise<CaptureResult>;
  /** Up to `perItem` candidates per item for each item's search terms, as the signed-in user. */
  match: (user: AuthedUser, terms: string[][], perItem: number) => Promise<MatchCandidate[][]>;
  /** The AI's choice of candidate (or none) for every item, in one call. */
  rerank: (items: RerankItem[]) => Promise<RerankResult>;
  /** Saves the capture as the signed-in user and returns its id. */
  storeCapture: (user: AuthedUser, row: CaptureRow) => Promise<string>;
};

const rerankItem = (item: MealItemDraft, candidates: MatchCandidate[]): RerankItem => ({
  name: item.name,
  detail: item.detail,
  brand: item.brand,
  quantity: item.quantity,
  unit: item.unit,
  grams: item.grams,
  candidates,
});

const markPicked = (matches: MatchCandidate[][], picks: (string | null)[] | null): StoredCandidate[][] =>
  picks ? matches.map((candidates, i) => candidates.map((food) => (food.id === picks[i] ? { ...food, picked: true as const } : food))) : matches;

export function handleCapture(request: Request, deps: CaptureDeps): Promise<Response> {
  return handleAiRoute(request, deps, {
    route: "capture",
    schema: CaptureRequestSchema,
    run: deps.parse,
    describeFailure: (error) =>
      error instanceof CaptureFailedError ? { error: "capture_failed", reason: error.reason } : null,
    // Matching, re-ranking and storing never take the draft away: a failure means the match rule
    // decides (null picks), estimates (no matches), or no capture id.
    extend: async (user, input, result) => {
      const items = result.draft.kind === "meal" ? (result.draft.meal?.items ?? []) : [];
      let matches: MatchCandidate[][] = items.map(() => []);
      if (items.length > 0) {
        try {
          matches = await deps.match(user, items.map((item) => item.search_terms), CAPTURE_CANDIDATES);
        } catch (error) {
          console.error("Could not match capture items", error);
        }
      }

      const rerankItems = items.map((item, i) => rerankItem(item, matches[i] ?? []));
      // With nothing to choose from, every item is an estimate and no call is needed.
      let picks: (string | null)[] | null = items.map(() => null);
      if (hasCandidates(rerankItems)) {
        try {
          const reranked = await deps.rerank(rerankItems);
          picks = reranked.picks;
          await recordAiUsage(deps, user, "rerank", reranked);
        } catch (error) {
          console.error("Could not re-rank capture matches", error);
          picks = null;
        }
      }

      let capture_id: string | null = null;
      try {
        capture_id = await deps.storeCapture(user, {
          input_text: input.text ?? null,
          had_image: input.image !== undefined,
          model: result.model,
          draft: result.draft,
          matches: markPicked(matches, picks),
        });
      } catch (error) {
        console.error("Could not store capture", error);
      }
      return { matches, capture_id, picks };
    },
  });
}
