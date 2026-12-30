import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { CaptureDraftSchema, type CaptureRequest, type ModifyItemRequest } from "@hh/shared";
import {
  AiProviderError,
  CaptureFailedError,
  captureText,
  validateDraft,
  type CaptureResult,
} from "../capture";
import { ModifyAnswerSchema, ModifyFailedError, modifyPrompt, revisedItemFromAnswer, type ModifyResult } from "../modify";
import { CAPTURE_SYSTEM_PROMPT } from "../prompts/capture-system";
import { MODIFY_SYSTEM_PROMPT } from "../prompts/modify-system";
import { RERANK_SYSTEM_PROMPT } from "../prompts/rerank-system";
import { picksFromAnswer, RerankAnswerSchema, RerankFailedError, rerankPrompt, type RerankItem, type RerankResult } from "../rerank";
import { readAnswer } from "../spent";

export const CLAUDE_CAPTURE_MODEL = "claude-opus-5-5";
// The only Claude model with a listed price in pricing.ts; the re-rank runs it at low effort.
export const CLAUDE_RERANK_MODEL = "claude-opus-5-5";
// Revising one item is a small estimate from text, so medium effort.
export const CLAUDE_MODIFY_MODEL = "claude-opus-5-5";

/** The one SDK method this provider needs, so tests can pass a fake. */
export type ClaudeCaptureClient = { beta: { messages: Pick<Anthropic["beta"]["messages"], "parse"> } };

/** SDK service failures (rate limits, outages) as AiProviderError; anything else unchanged. */
function providerError(error: unknown): unknown {
  if (error instanceof Anthropic.RateLimitError) return new AiProviderError("busy", 429, { cause: error });
  if (error instanceof Anthropic.APIError) return new AiProviderError("unavailable", error.status, { cause: error });
  return error;
}

export async function parseCaptureWithClaude(
  client: ClaudeCaptureClient,
  input: CaptureRequest,
): Promise<CaptureResult> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (input.image) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: input.image.media_type, data: input.image.data },
    });
  }
  content.push({ type: "text", text: captureText(input) });

  let response;
  try {
    response = await client.beta.messages.parse({
      model: CLAUDE_CAPTURE_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: CAPTURE_SYSTEM_PROMPT,
      output_config: { effort: "high", format: zodOutputFormat(CaptureDraftSchema) },
      messages: [{ role: "user", content }],
    });
  } catch (error) {
    throw providerError(error);
  }

  return readAnswer(response.model, response.usage, () => {
    if (response.stop_reason === "refusal") throw new CaptureFailedError("refusal");
    if (response.stop_reason === "max_tokens") throw new CaptureFailedError("truncated");
    return { draft: validateDraft(response.parsed_output), model: response.model, usage: response.usage };
  });
}

/** One call for the whole meal: the candidate that fits each item, or null. */
export async function rerankWithClaude(client: ClaudeCaptureClient, items: RerankItem[]): Promise<RerankResult> {
  let response;
  try {
    response = await client.beta.messages.parse({
      model: CLAUDE_RERANK_MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: RERANK_SYSTEM_PROMPT,
      output_config: { effort: "low", format: zodOutputFormat(RerankAnswerSchema) },
      messages: [{ role: "user", content: [{ type: "text", text: rerankPrompt(items) }] }],
    });
  } catch (error) {
    throw providerError(error);
  }

  return readAnswer(response.model, response.usage, () => {
    if (response.stop_reason === "refusal") throw new RerankFailedError("refusal");
    if (response.stop_reason === "max_tokens") throw new RerankFailedError("truncated");
    return { picks: picksFromAnswer(items, response.parsed_output), model: response.model, usage: response.usage };
  });
}

/** The item revised as the person described. */
export async function modifyItemWithClaude(client: ClaudeCaptureClient, input: ModifyItemRequest): Promise<ModifyResult> {
  let response;
  try {
    response = await client.beta.messages.parse({
      model: CLAUDE_MODIFY_MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: MODIFY_SYSTEM_PROMPT,
      output_config: { effort: "medium", format: zodOutputFormat(ModifyAnswerSchema) },
      messages: [{ role: "user", content: [{ type: "text", text: modifyPrompt(input) }] }],
    });
  } catch (error) {
    throw providerError(error);
  }

  return readAnswer(response.model, response.usage, () => {
    if (response.stop_reason === "refusal") throw new ModifyFailedError("refusal");
    if (response.stop_reason === "max_tokens") throw new ModifyFailedError("truncated");
    return { draft: revisedItemFromAnswer(response.parsed_output), model: response.model, usage: response.usage };
  });
}
