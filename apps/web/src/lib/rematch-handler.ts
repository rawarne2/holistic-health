import type { RerankResult } from "@hh/ai";
import { RematchRequestSchema, type MatchCandidate, type RematchResponse } from "@hh/shared";
import { authedInput, recordAiUsage, type AiRouteDeps } from "@/lib/ai-handler";
import type { AuthedUser } from "@/lib/auth";
import { CAPTURE_CANDIDATES, type CaptureDeps } from "@/lib/capture-handler";

export type RematchDeps = AiRouteDeps & {
  /** Up to `perItem` candidates per item for each item's search terms, as the signed-in user. */
  match: (user: AuthedUser, terms: string[][], perItem: number) => Promise<MatchCandidate[][]>;
  rerank: CaptureDeps["rerank"];
};

/**
 * After a question is answered: the database foods for the answer's search terms, and the AI's
 * choice among them (recorded in ai_usage as "rerank"). A failed choice still returns the
 * candidates, with `reranked: false`; with no candidates there is nothing to choose and no AI call.
 */
export async function handleRematch(request: Request, deps: RematchDeps): Promise<Response> {
  const accepted = await authedInput(request, deps, RematchRequestSchema);
  if (accepted instanceof Response) return accepted;
  const { user, input } = accepted;

  let candidates: MatchCandidate[];
  try {
    [candidates = []] = await deps.match(user, [input.search_terms], CAPTURE_CANDIDATES);
  } catch (error) {
    console.error("Could not match an answered item", error);
    return Response.json({ error: "match_failed" }, { status: 502 });
  }

  const response: RematchResponse = { candidates, pick: null, reranked: false };
  if (candidates.length === 0) return Response.json(response);

  let reranked: RerankResult;
  try {
    const { search_terms: _, ...item } = input;
    reranked = await deps.rerank([{ ...item, candidates }]);
  } catch (error) {
    console.error("Could not re-rank an answered item", error);
    return Response.json(response);
  }
  await recordAiUsage(deps, user, "rerank", reranked);
  return Response.json({ ...response, pick: reranked.picks[0] ?? null, reranked: true });
}
