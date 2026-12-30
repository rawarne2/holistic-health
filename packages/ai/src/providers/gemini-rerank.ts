import { ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { RERANK_SYSTEM_PROMPT } from "../prompts/rerank-system";
import { picksFromAnswer, RerankAnswerSchema, RerankFailedError, rerankPrompt, type RerankItem, type RerankResult } from "../rerank";
import { readAnswer } from "../spent";
import { generateGeminiJson, type GeminiClient } from "./gemini-json";

// Choosing among listed foods is a small judgement over short text, so the fast, cheap model is
// the first choice. Its accuracy is measured with `packages/ai/scripts/measure-match.ts`.
export const GEMINI_RERANK_MODEL = "gemini-3.5-flash-lite";

const RERANK_JSON_SCHEMA = z.toJSONSchema(RerankAnswerSchema);

/** One call for the whole meal: the candidate that fits each item, or null. */
export async function rerankWithGemini(
  client: GeminiClient,
  items: RerankItem[],
  model: string = GEMINI_RERANK_MODEL,
): Promise<RerankResult> {
  const result = await generateGeminiJson(client, {
    model,
    system: RERANK_SYSTEM_PROMPT,
    parts: [{ text: rerankPrompt(items) }],
    schema: RERANK_JSON_SCHEMA,
    thinking: ThinkingLevel.LOW,
  });
  return readAnswer(model, result.usage, () => {
    if (result.outcome !== "ok") throw new RerankFailedError(result.outcome);
    return { picks: picksFromAnswer(items, result.value), model, usage: result.usage };
  });
}
