import type { RerankItem, RerankResult } from "@hh/ai";
import { RematchRequestSchema, type MatchCandidate, type RematchResponse } from "@hh/shared";
import { checkBudget, type BudgetedDeps } from "@/lib/ai-budget";
import { authedInput, recordAiUsage, recordUnusableAnswer } from "@/lib/ai-handler";
import type { AuthedUser } from "@/lib/auth";
import { CAPTURE_CANDIDATES, type CaptureDeps } from "@/lib/capture-handler";

export type RematchDeps = BudgetedDeps & {
  /** Up to `perItem` candidates per item for each item's search terms, as the signed-in user. */
  match: (user: AuthedUser, terms: string[][], perItem: number) => Promise<MatchCandidate[][]>;
  rerank: CaptureDeps["rerank"];
};

/**
 * The database foods for one item's search terms, and the AI's choice among them (recorded in
 * ai_usage as "rerank"). A failed choice still returns the candidates, with `reranked: false`;
 * with no candidates there is nothing to choose and no AI call, and neither is there when `useAi` is
 * false. Throws when the database lookup fails.
 */
export async function matchAndRerank(
  deps: RematchDeps,
  user: AuthedUser,
  item: Omit<RerankItem, "candidates">,
  searchTerms: string[],
  useAi = true,
): Promise<RematchResponse> {
  const [candidates = []] = await deps.match(user, [searchTerms], CAPTURE_CANDIDATES);
  const response: RematchResponse = { candidates, pick: null, reranked: false };
  if (candidates.length === 0 || !useAi) return response;

  let reranked: RerankResult;
  try {
    reranked = await deps.rerank([{ ...item, candidates }]);
  } catch (error) {
    console.error("Could not re-rank an item", error);
    await recordUnusableAnswer(deps, user, "rerank", error);
    return response;
  }
  await recordAiUsage(deps, user, "rerank", reranked);
  return { ...response, pick: reranked.picks[0] ?? null, reranked: true };
}

/**
 * After a question is answered: the answer's database foods and the AI's choice among them. Over the daily
 * budget the foods come without the AI's choice, not as an error, because the app cannot apply an answer
 * that failed.
 */
export async function handleRematch(request: Request, deps: RematchDeps): Promise<Response> {
  const accepted = await authedInput(request, deps, RematchRequestSchema);
  if (accepted instanceof Response) return accepted;
  const { user, input } = accepted;
  const { search_terms, ...item } = input;

  const useAi = (await checkBudget(deps, user)) === "ok";
  try {
    return Response.json(await matchAndRerank(deps, user, item, search_terms, useAi));
  } catch (error) {
    console.error("Could not match an answered item", error);
    return Response.json({ error: "match_failed" }, { status: 502 });
  }
}
