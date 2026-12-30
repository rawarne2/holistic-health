import type { CaptureProvider, RerankProvider } from "@hh/ai";
import { fillUsage } from "@/lib/ai-budget";
import { authenticate } from "@/lib/auth";
import { handleCapture } from "@/lib/capture-handler";
import { createCaptureProvider, createRerankProvider, reserveCallIn } from "@/lib/capture-provider";
import { storeCapture } from "@/lib/captures";
import { matchExercises, matchFoods } from "@/lib/match";

// High-effort reading of a photo can take a while; allow up to a minute.
export const maxDuration = 60;

let provider: CaptureProvider | undefined;
let reranker: RerankProvider | undefined;

const providerEnv = () => ({
  AI_PROVIDER: process.env.AI_PROVIDER,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  GEMINI_RERANK_MODEL: process.env.GEMINI_RERANK_MODEL,
});

function captureProvider(): CaptureProvider {
  return (provider ??= createCaptureProvider(providerEnv()));
}

function rerankProvider(): RerankProvider {
  return (reranker ??= createRerankProvider(providerEnv()));
}

export async function POST(request: Request) {
  return handleCapture(request, {
    authenticate,
    reserveCall: reserveCallIn(providerEnv()),
    fillUsage,
    match: matchFoods,
    matchExercises,
    storeCapture,
    parse: (input) => captureProvider()(input),
    rerank: (items) => rerankProvider()(items),
  });
}
