import { ThinkingLevel, type Part } from "@google/genai";
import { CaptureDraftSchema, type CaptureRequest } from "@hh/shared";
import { z } from "zod";
import { CaptureFailedError, captureText, validateDraft, type CaptureResult } from "../capture";
import { CAPTURE_SYSTEM_PROMPT } from "../prompts/capture-system";
import { readAnswer } from "../spent";
import { generateGeminiJson, type GeminiClient } from "./gemini-json";

// Measured on the 30 test meals (`packages/ai/scripts/measure-match.ts`): with the re-rank,
// gemini-3.5-flash-lite matched 85.7% of items right and 1.2% wrong in the latest run. On
// 2026-11-29 capture took a median 1.68 s (slowest 2.61 s) with no failures, and the re-rank a
// median 0.78 s. gemini-3.6-flash could not be compared: its free-tier quota returned HTTP 429
// on 28 of 30 meals. Earlier (2026-11-17) it took about 6 s a capture, and gemini-3.8-flash timed
// out with HTTP 504.
export const GEMINI_CAPTURE_MODEL = "gemini-3.5-flash-lite";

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
  parts.push({ text: captureText(input) });

  const result = await generateGeminiJson(client, {
    model,
    system: CAPTURE_SYSTEM_PROMPT,
    parts,
    schema: CAPTURE_JSON_SCHEMA,
    // Low: flash-lite at High failed 3 of 3 (HTTP 503), and Low was fastest on 3.6-flash (spec timing tables).
    thinking: ThinkingLevel.LOW,
  });
  return readAnswer(model, result.usage, () => {
    if (result.outcome !== "ok") throw new CaptureFailedError(result.outcome);
    return { draft: validateDraft(result.value), model, usage: result.usage };
  });
}
