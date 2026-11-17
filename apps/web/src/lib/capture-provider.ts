import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import {
  AiProviderError,
  parseCaptureWithClaude,
  parseCaptureWithGemini,
  readLabelWithGemini,
  type CaptureProvider,
  type LabelProvider,
} from "@hh/ai";

const GEMINI_TIMEOUT_MS = 45_000;

export type ProviderEnv = {
  AI_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_LABEL_MODEL?: string;
};

const missingKey = async (): Promise<never> => {
  throw new AiProviderError("unavailable", undefined, { cause: "GEMINI_API_KEY is not set" });
};

// Give up before the route's 60-second limit so the app gets a clear error, not a hang.
const geminiClient = (apiKey: string) => new GoogleGenAI({ apiKey, httpOptions: { timeout: GEMINI_TIMEOUT_MS } });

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
