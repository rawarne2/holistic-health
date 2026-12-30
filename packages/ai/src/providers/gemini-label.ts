import { ThinkingLevel, type Part } from "@google/genai";
import { LabelDraftSchema, type LabelRequest } from "@hh/shared";
import { z } from "zod";
import { LabelFailedError, type LabelResult } from "../label";
import { LABEL_SYSTEM_PROMPT } from "../prompts/label-system";
import { readAnswer } from "../spent";
import { generateGeminiJson, type GeminiClient } from "./gemini-json";

// Reading printed numbers is closer to transcription than judgement, so the small, fast model
// is the first choice (1 to 2.5 s on text in the 2026-11-17 timing runs). Accuracy on real
// labels is measured with `packages/ai/scripts/measure-label.ts` before relying on it.
export const GEMINI_LABEL_MODEL = "gemini-3.5-flash-lite";

const LABEL_JSON_SCHEMA = z.toJSONSchema(LabelDraftSchema);

export async function readLabelWithGemini(
  client: GeminiClient,
  input: LabelRequest,
  model: string = GEMINI_LABEL_MODEL,
): Promise<LabelResult> {
  const parts: Part[] = [{ inlineData: { mimeType: input.label.media_type, data: input.label.data } }];
  if (input.front) {
    parts.push({ inlineData: { mimeType: input.front.media_type, data: input.front.data } });
  }
  parts.push({
    text: input.front
      ? "Read the nutrition label in the first photo. Take the product name and brand from the second photo, the front of the package."
      : "Read the nutrition label in the first photo.",
  });

  const result = await generateGeminiJson(client, {
    model,
    system: LABEL_SYSTEM_PROMPT,
    parts,
    schema: LABEL_JSON_SCHEMA,
    thinking: ThinkingLevel.LOW,
  });
  return readAnswer(model, result.usage, () => {
    if (result.outcome !== "ok") throw new LabelFailedError(result.outcome);

    const parsed = LabelDraftSchema.safeParse(result.value);
    if (!parsed.success) throw new LabelFailedError("unparseable");
    if (!parsed.data.is_nutrition_label) throw new LabelFailedError("not_a_label");

    return { draft: parsed.data, model, usage: result.usage };
  });
}
