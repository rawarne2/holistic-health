import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { AiProviderError, parseCaptureWithClaude, parseCaptureWithGemini, type CaptureProvider } from "@hh/ai";

export type ProviderEnv = { AI_PROVIDER?: string; GEMINI_API_KEY?: string; GEMINI_MODEL?: string };

/**
 * Picks the AI provider from settings. Gemini is the default; set AI_PROVIDER=claude to
 * switch (the Anthropic SDK then reads ANTHROPIC_API_KEY itself).
 */
export function createCaptureProvider(env: ProviderEnv): CaptureProvider {
  if (env.AI_PROVIDER === "claude") {
    const client = new Anthropic();
    return (input) => parseCaptureWithClaude(client, input);
  }
  if (!env.GEMINI_API_KEY) {
    return async () => {
      throw new AiProviderError("unavailable", undefined, { cause: "GEMINI_API_KEY is not set" });
    };
  }
  const client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  const model = env.GEMINI_MODEL || undefined;
  return (input) => parseCaptureWithGemini(client, input, model);
}
