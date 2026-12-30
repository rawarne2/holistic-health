import type { ModifyProvider, RerankProvider } from "@hh/ai";
import { overDailyBudget } from "@/lib/ai-budget";
import { authenticate } from "@/lib/auth";
import { createModifyProvider, createRerankProvider } from "@/lib/capture-provider";
import { matchFoods } from "@/lib/match";
import { handleModifyItem } from "@/lib/modify-handler";
import { recordUsage } from "@/lib/usage";

// The revision, a database lookup, and a re-rank, each with its own shorter limit.
export const maxDuration = 60;

let modifier: ModifyProvider | undefined;
let reranker: RerankProvider | undefined;

const providerEnv = () => ({
  AI_PROVIDER: process.env.AI_PROVIDER,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODIFY_MODEL: process.env.GEMINI_MODIFY_MODEL,
  GEMINI_RERANK_MODEL: process.env.GEMINI_RERANK_MODEL,
});

function modifyProvider(): ModifyProvider {
  return (modifier ??= createModifyProvider(providerEnv()));
}

function rerankProvider(): RerankProvider {
  return (reranker ??= createRerankProvider(providerEnv()));
}

export async function POST(request: Request) {
  return handleModifyItem(request, {
    authenticate,
    recordUsage,
    overBudget: overDailyBudget,
    modify: (input) => modifyProvider()(input),
    match: matchFoods,
    rerank: (items) => rerankProvider()(items),
  });
}
