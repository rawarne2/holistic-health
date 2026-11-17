import { ApiError, ThinkingLevel, type GoogleGenAI, type Part } from "@google/genai";
import { CaptureDraftSchema, type CaptureRequest } from "@hh/shared";
import { z } from "zod";
import {
  AiProviderError,
  CaptureFailedError,
  DEFAULT_PHOTO_INSTRUCTION,
  validateDraft,
  type CaptureResult,
} from "../capture";
import { CAPTURE_SYSTEM_PROMPT } from "../prompts/capture-system";

// Measured 2026-11-17 on a free-tier key: gemini-3.6-flash answered a capture in about 6 s,
// gemini-4-hydrogen in about 19 s, and gemini-3.8-flash timed out with HTTP 504 after 2 minutes.
// Re-check with `packages/ai/scripts/compare-models.ts` before changing this.
export const GEMINI_CAPTURE_MODEL = "gemini-3.6-flash";

/** The one SDK method this provider needs, so tests can pass a fake. */
export type GeminiCaptureClient = { models: Pick<GoogleGenAI["models"], "generateContent"> };

const CAPTURE_JSON_SCHEMA = z.toJSONSchema(CaptureDraftSchema);

// Finish reasons that mean Gemini declined to answer rather than failed to.
const REFUSAL_REASONS = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);

export async function parseCaptureWithGemini(
  client: GeminiCaptureClient,
  input: CaptureRequest,
  model: string = GEMINI_CAPTURE_MODEL,
): Promise<CaptureResult> {
  const parts: Part[] = [];
  if (input.image) {
    parts.push({ inlineData: { mimeType: input.image.media_type, data: input.image.data } });
  }
  parts.push({ text: input.text ?? DEFAULT_PHOTO_INSTRUCTION });

  let response;
  try {
    response = await client.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: CAPTURE_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseJsonSchema: CAPTURE_JSON_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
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
    throw new CaptureFailedError("refusal");
  }
  if (finishReason === "MAX_TOKENS") throw new CaptureFailedError("truncated");

  const text = response.text;
  if (!text) throw new CaptureFailedError("unparseable");
  let candidate: unknown;
  try {
    candidate = JSON.parse(text);
  } catch {
    throw new CaptureFailedError("unparseable");
  }

  // Gemini counts cached tokens inside the prompt total and reports thinking separately.
  const usage = response.usageMetadata;
  const cached = usage?.cachedContentTokenCount ?? 0;
  return {
    draft: validateDraft(candidate),
    model,
    usage: {
      input_tokens: (usage?.promptTokenCount ?? 0) - cached,
      output_tokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
      cache_read_input_tokens: cached,
    },
  };
}
