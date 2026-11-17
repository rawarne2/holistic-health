import { ApiError, type GoogleGenAI, type Part, type ThinkingLevel } from "@google/genai";
import { AiProviderError } from "../capture";
import type { TokenUsage } from "../pricing";

/** The one SDK method the Gemini providers need, so tests can pass a fake. */
export type GeminiClient = { models: Pick<GoogleGenAI["models"], "generateContent"> };

// Finish reasons that mean Gemini declined to answer rather than failed to.
const REFUSAL_REASONS = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);

export type GeminiJsonOutcome =
  | { outcome: "ok"; value: unknown; usage: TokenUsage }
  | { outcome: "refusal" | "truncated" | "unparseable" };

/**
 * Asks Gemini for JSON matching `schema` and parses it. Service failures (rate limits, outages,
 * timeouts) throw AiProviderError; problems with the answer itself come back as an outcome.
 */
export async function generateGeminiJson(
  client: GeminiClient,
  request: { model: string; system: string; parts: Part[]; schema: unknown; thinking: ThinkingLevel },
): Promise<GeminiJsonOutcome> {
  let response;
  try {
    response = await client.models.generateContent({
      model: request.model,
      contents: [{ role: "user", parts: request.parts }],
      config: {
        systemInstruction: request.system,
        responseMimeType: "application/json",
        responseJsonSchema: request.schema,
        thinkingConfig: { thinkingLevel: request.thinking },
      },
    });
  } catch (error) {
    if (error instanceof ApiError) {
      throw new AiProviderError(error.status === 429 ? "busy" : "unavailable", error.status, { cause: error });
    }
    // Anything else from the SDK call is a timeout or a network failure.
    throw new AiProviderError("unavailable", undefined, { cause: error });
  }

  const finishReason = response.candidates?.[0]?.finishReason;
  if (response.promptFeedback?.blockReason || (finishReason && REFUSAL_REASONS.has(finishReason))) {
    return { outcome: "refusal" };
  }
  if (finishReason === "MAX_TOKENS") return { outcome: "truncated" };

  const text = response.text;
  if (!text) return { outcome: "unparseable" };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { outcome: "unparseable" };
  }

  // Gemini counts cached tokens inside the prompt total and reports thinking separately.
  const usage = response.usageMetadata;
  const cached = usage?.cachedContentTokenCount ?? 0;
  return {
    outcome: "ok",
    value,
    usage: {
      input_tokens: (usage?.promptTokenCount ?? 0) - cached,
      output_tokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
      cache_read_input_tokens: cached,
    },
  };
}
