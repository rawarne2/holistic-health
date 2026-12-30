import type { RerankProvider } from "@hh/ai";
import { fillUsage } from "@/lib/ai-budget";
import { authenticate } from "@/lib/auth";
import { createRerankProvider, reserveCallIn } from "@/lib/capture-provider";
import { matchFoods } from "@/lib/match";
import { handleRematch } from "@/lib/rematch-handler";

let reranker: RerankProvider | undefined;

const providerEnv = () => ({
  AI_PROVIDER: process.env.AI_PROVIDER,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_RERANK_MODEL: process.env.GEMINI_RERANK_MODEL,
});

function rerankProvider(): RerankProvider {
  return (reranker ??= createRerankProvider(providerEnv()));
}

export async function POST(request: Request) {
  return handleRematch(request, {
    authenticate,
    reserveCall: reserveCallIn(providerEnv()),
    fillUsage,
    match: matchFoods,
    rerank: (items) => rerankProvider()(items),
  });
}
