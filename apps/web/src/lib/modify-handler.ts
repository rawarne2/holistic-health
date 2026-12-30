import { AiProviderError, type ModifyResult } from "@hh/ai";
import { ModifyItemRequestSchema, type ModifyItemRequest, type ModifyItemResponse, type RematchResponse } from "@hh/shared";
import { budgetRefusal } from "@/lib/ai-budget";
import { authedInput, recordAiUsage, recordUnusableAnswer } from "@/lib/ai-handler";
import { matchAndRerank, type RematchDeps } from "@/lib/rematch-handler";

export type ModifyDeps = RematchDeps & {
  modify: (input: ModifyItemRequest) => Promise<ModifyResult>;
};

/**
 * "AI modify": the AI revises one item as the person described (recorded in ai_usage as "modify"),
 * then the revised item is re-matched like an answered question. A failed revision is a 502 (429
 * when the AI is busy or the daily budget is used up), and the app keeps the item as it was.
 */
export async function handleModifyItem(request: Request, deps: ModifyDeps): Promise<Response> {
  const accepted = await authedInput(request, deps, ModifyItemRequestSchema);
  if (accepted instanceof Response) return accepted;
  const { user, input } = accepted;
  const refusal = await budgetRefusal(deps, user);
  if (refusal) return refusal;

  let modified: ModifyResult;
  try {
    modified = await deps.modify(input);
  } catch (error) {
    if (error instanceof AiProviderError && error.kind === "busy") return Response.json({ error: "busy" }, { status: 429 });
    console.error("Could not modify an item", error);
    await recordUnusableAnswer(deps, user, "modify", error);
    return Response.json({ error: "modify_failed" }, { status: 502 });
  }
  await recordAiUsage(deps, user, "modify", modified);

  const { draft } = modified;
  let matched: RematchResponse;
  try {
    const { name, detail, brand, quantity, unit, grams } = draft;
    matched = await matchAndRerank(deps, user, { name, detail, brand, quantity, unit, grams }, draft.search_terms);
  } catch (error) {
    console.error("Could not match a modified item", error);
    return Response.json({ error: "match_failed" }, { status: 502 });
  }
  const response: ModifyItemResponse = { draft, ...matched };
  return Response.json(response);
}
