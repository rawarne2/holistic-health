import { ThinkingLevel, type Part } from "@google/genai";
import { CaptureDraftSchema, type CaptureRequest } from "@hh/shared";
import { z } from "zod";
import { CaptureFailedError, DEFAULT_PHOTO_INSTRUCTION, validateDraft, type CaptureResult } from "../capture";
import { CAPTURE_SYSTEM_PROMPT } from "../prompts/capture-system";
import { generateGeminiJson, type GeminiClient } from "./gemini-json";

// Measured 2026-11-17 on a free-tier key: gemini-3.6-flash answered a capture in about 6 s,
// gemini-4-hydrogen in about 19 s, and gemini-3.8-flash timed out with HTTP 504 after 2 minutes.
// Re-check with `packages/ai/scripts/compare-models.ts` before changing this.
export const GEMINI_CAPTURE_MODEL = "gemini-3.6-flash";

/** Kept under its original name; the same client shape serves every Gemini provider. */
export type GeminiCaptureClient = GeminiClient;

const CAPTURE_JSON_SCHEMA = z.toJSONSchema(CaptureDraftSchema);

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

  const result = await generateGeminiJson(client, {
    model,
    system: CAPTURE_SYSTEM_PROMPT,
    parts,
    schema: CAPTURE_JSON_SCHEMA,
    // Low: flash-lite at High failed 3 of 3 (HTTP 503), and Low was fastest on 3.6-flash (spec timing tables).
    thinking: ThinkingLevel.LOW,
  });
  if (result.outcome !== "ok") throw new CaptureFailedError(result.outcome);

  return { draft: validateDraft(result.value), model, usage: result.usage };
}
