import { ThinkingLevel } from "@google/genai";
import type { ModifyItemRequest } from "@hh/shared";
import { z } from "zod";
import { ModifyAnswerSchema, ModifyFailedError, modifyPrompt, revisedItemFromAnswer, type ModifyResult } from "../modify";
import { MODIFY_SYSTEM_PROMPT } from "../prompts/modify-system";
import { readAnswer } from "../spent";
import { generateGeminiJson, type GeminiClient } from "./gemini-json";

// Revising one described item is short text in and out, like the re-rank, so the fast, cheap model
// that already reads captures is the first choice.
export const GEMINI_MODIFY_MODEL = "gemini-3.5-flash-lite";

const MODIFY_JSON_SCHEMA = z.toJSONSchema(ModifyAnswerSchema);

/** The item revised as the person described. */
export async function modifyItemWithGemini(
  client: GeminiClient,
  input: ModifyItemRequest,
  model: string = GEMINI_MODIFY_MODEL,
): Promise<ModifyResult> {
  const result = await generateGeminiJson(client, {
    model,
    system: MODIFY_SYSTEM_PROMPT,
    parts: [{ text: modifyPrompt(input) }],
    schema: MODIFY_JSON_SCHEMA,
    thinking: ThinkingLevel.LOW,
  });
  return readAnswer(model, result.usage, () => {
    if (result.outcome !== "ok") throw new ModifyFailedError(result.outcome);
    return { draft: revisedItemFromAnswer(result.value), model, usage: result.usage };
  });
}
