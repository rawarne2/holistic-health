import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { CaptureDraftSchema, type CaptureRequest } from "@hh/shared";
import {
  AiProviderError,
  CaptureFailedError,
  DEFAULT_PHOTO_INSTRUCTION,
  validateDraft,
  type CaptureResult,
} from "../capture";
import { CAPTURE_SYSTEM_PROMPT } from "../prompts/capture-system";

export const CLAUDE_CAPTURE_MODEL = "claude-opus-5-5";

/** The one SDK method this provider needs, so tests can pass a fake. */
export type ClaudeCaptureClient = { beta: { messages: Pick<Anthropic["beta"]["messages"], "parse"> } };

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
  content.push({ type: "text", text: input.text ?? DEFAULT_PHOTO_INSTRUCTION });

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
    if (error instanceof Anthropic.RateLimitError) throw new AiProviderError("busy", 429, { cause: error });
    if (error instanceof Anthropic.APIError) throw new AiProviderError("unavailable", error.status, { cause: error });
    throw error;
  }

  if (response.stop_reason === "refusal") throw new CaptureFailedError("refusal");
  if (response.stop_reason === "max_tokens") throw new CaptureFailedError("truncated");

  return { draft: validateDraft(response.parsed_output), model: response.model, usage: response.usage };
}
