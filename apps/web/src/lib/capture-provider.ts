import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import {
  AiProviderError,
  CLAUDE_CAPTURE_MODEL,
  CLAUDE_MODIFY_MODEL,
  CLAUDE_RERANK_MODEL,
  GEMINI_CAPTURE_MODEL,
  GEMINI_LABEL_MODEL,
  GEMINI_MODIFY_MODEL,
  GEMINI_RERANK_MODEL,
  modifyItemWithClaude,
  modifyItemWithGemini,
  parseCaptureWithClaude,
  parseCaptureWithGemini,
  readLabelWithGemini,
  rerankWithClaude,
  rerankWithGemini,
  type CaptureProvider,
  type LabelProvider,
  type ModifyProvider,
  type RerankProvider,
} from "@hh/ai";
import { reserveCall, type BudgetDeps, type BudgetedRoute } from "@/lib/ai-budget";

const GEMINI_TIMEOUT_MS = 45_000;
// The re-rank runs after a capture that may have taken most of the route's minute, and it is
// optional (a failure falls back to the match rule), so it gets a short limit and no retries
// (the Gemini SDK retries only when given retryOptions; the Anthropic SDK is told maxRetries 0).
const RERANK_TIMEOUT_MS = 12_000;
// "AI modify" runs a revision, a database lookup and a re-rank inside the route's minute, so the
// revision gets less than a capture.
const MODIFY_TIMEOUT_MS = 30_000;

export type ProviderEnv = {
  AI_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_LABEL_MODEL?: string;
  GEMINI_RERANK_MODEL?: string;
  GEMINI_MODIFY_MODEL?: string;
};

const missingKey = async (): Promise<never> => {
  throw new AiProviderError("unavailable", undefined, { cause: "GEMINI_API_KEY is not set" });
};

// Give up before the route's 60-second limit so the app gets a clear error, not a hang.
const geminiClient = (apiKey: string, timeout = GEMINI_TIMEOUT_MS) => new GoogleGenAI({ apiKey, httpOptions: { timeout } });

/**
 * Picks the AI provider from settings. Gemini is the default; set AI_PROVIDER=claude to
 * switch (the Anthropic SDK then reads ANTHROPIC_API_KEY itself).
 */
export function createCaptureProvider(env: ProviderEnv): CaptureProvider {
  if (env.AI_PROVIDER === "claude") {
    const client = new Anthropic();
    return (input) => parseCaptureWithClaude(client, input);
  }
  if (!env.GEMINI_API_KEY) return missingKey;
  const client = geminiClient(env.GEMINI_API_KEY);
  const model = env.GEMINI_MODEL || undefined;
  return (input) => parseCaptureWithGemini(client, input, model);
}

/**
 * Label reading always uses Gemini, whatever AI_PROVIDER says: there is no Claude label reader yet.
 * GEMINI_LABEL_MODEL overrides the default model for this route only.
 */
export function createLabelProvider(env: ProviderEnv): LabelProvider {
  if (!env.GEMINI_API_KEY) return missingKey;
  const client = geminiClient(env.GEMINI_API_KEY);
  const model = env.GEMINI_LABEL_MODEL || undefined;
  return (input) => readLabelWithGemini(client, input, model);
}

/**
 * The AI choice among a capture's database candidates, from the same AI_PROVIDER as capture.
 * GEMINI_RERANK_MODEL overrides the default Gemini model for this call only.
 */
export function createRerankProvider(env: ProviderEnv): RerankProvider {
  if (env.AI_PROVIDER === "claude") {
    const client = new Anthropic({ timeout: RERANK_TIMEOUT_MS, maxRetries: 0 });
    return (items) => rerankWithClaude(client, items);
  }
  if (!env.GEMINI_API_KEY) return missingKey;
  const client = geminiClient(env.GEMINI_API_KEY, RERANK_TIMEOUT_MS);
  const model = env.GEMINI_RERANK_MODEL || undefined;
  return (items) => rerankWithGemini(client, items, model);
}

/**
 * "AI modify" (revise one described item), from the same AI_PROVIDER as capture.
 * GEMINI_MODIFY_MODEL overrides the default Gemini model for this call only.
 */
export function createModifyProvider(env: ProviderEnv): ModifyProvider {
  if (env.AI_PROVIDER === "claude") {
    const client = new Anthropic({ timeout: MODIFY_TIMEOUT_MS, maxRetries: 0 });
    return (input) => modifyItemWithClaude(client, input);
  }
  if (!env.GEMINI_API_KEY) return missingKey;
  const client = geminiClient(env.GEMINI_API_KEY, MODIFY_TIMEOUT_MS);
  const model = env.GEMINI_MODIFY_MODEL || undefined;
  return (input) => modifyItemWithGemini(client, input, model);
}

/** The model that the providers above ask for each kind of call. */
export function modelFor(route: BudgetedRoute, env: ProviderEnv): string {
  const claude = env.AI_PROVIDER === "claude";
  switch (route) {
    case "capture":
      return claude ? CLAUDE_CAPTURE_MODEL : env.GEMINI_MODEL || GEMINI_CAPTURE_MODEL;
    case "label":
      return env.GEMINI_LABEL_MODEL || GEMINI_LABEL_MODEL;
    case "rerank":
      return claude ? CLAUDE_RERANK_MODEL : env.GEMINI_RERANK_MODEL || GEMINI_RERANK_MODEL;
    case "modify":
      return claude ? CLAUDE_MODIFY_MODEL : env.GEMINI_MODIFY_MODEL || GEMINI_MODIFY_MODEL;
  }
}

/** Reserves a call under the name of the model it will ask, so one that never comes back still says which it was. */
export const reserveCallIn =
  (env: ProviderEnv): BudgetDeps["reserveCall"] =>
  (user, route) =>
    reserveCall(user, route, modelFor(route, env));
