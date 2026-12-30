import type { RerankProvider } from "@hh/ai";
import { overDailyBudget } from "@/lib/ai-budget";
import { authenticate } from "@/lib/auth";
import { createRerankProvider } from "@/lib/capture-provider";
import { matchFoods } from "@/lib/match";
import { handleRematch } from "@/lib/rematch-handler";
import { recordUsage } from "@/lib/usage";

let reranker: RerankProvider | undefined;

function rerankProvider(): RerankProvider {
  return (reranker ??= createRerankProvider({
    AI_PROVIDER: process.env.AI_PROVIDER,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_RERANK_MODEL: process.env.GEMINI_RERANK_MODEL,
  }));
}

export async function POST(request: Request) {
  return handleRematch(request, {
    authenticate,
    recordUsage,
    overBudget: overDailyBudget,
    match: matchFoods,
    rerank: (items) => rerankProvider()(items),
  });
}
