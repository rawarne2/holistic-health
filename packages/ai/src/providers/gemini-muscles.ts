import { ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { MuscleAnswerSchema, MusclesFailedError, musclesPrompt, type MuscleAnswer, type MuscleInput } from "../muscles";
import { MUSCLES_SYSTEM_PROMPT } from "../prompts/muscles-system";
import type { TokenUsage } from "../pricing";
import { generateGeminiJson, type GeminiClient } from "./gemini-json";

// Naming muscles for a short batch of exercises is a small judgement over short text, so the fast,
// cheap model is the first choice.
export const GEMINI_MUSCLES_MODEL = "gemini-3.5-flash-lite";

const MUSCLES_JSON_SCHEMA = z.toJSONSchema(MuscleAnswerSchema);

/** One call for a batch of exercises (about 25): the detailed muscles the model assigns to each. */
export async function assignMusclesWithGemini(
  client: GeminiClient,
  batch: MuscleInput[],
  model: string = GEMINI_MUSCLES_MODEL,
): Promise<{ answers: MuscleAnswer; model: string; usage: TokenUsage }> {
  const result = await generateGeminiJson(client, {
    model,
    system: MUSCLES_SYSTEM_PROMPT,
    parts: [{ text: musclesPrompt(batch) }],
    schema: MUSCLES_JSON_SCHEMA,
    thinking: ThinkingLevel.LOW,
  });
  if (result.outcome !== "ok") throw new MusclesFailedError(result.outcome, result.usage);
  const parsed = MuscleAnswerSchema.safeParse(result.value);
  if (!parsed.success) throw new MusclesFailedError("unparseable", result.usage);
  return { answers: parsed.data, model, usage: result.usage };
}
