import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { CaptureDraftSchema, isCoherentDraft, type CaptureDraft, type CaptureRequest } from "@hh/shared";
import { CAPTURE_SYSTEM_PROMPT } from "./prompts/capture-system";
import type { TokenUsage } from "./pricing";

export const CAPTURE_MODEL = "claude-opus-5-5";

export type CaptureFailureReason = "refusal" | "truncated" | "unparseable" | "incoherent";

export class CaptureFailedError extends Error {
  constructor(readonly reason: CaptureFailureReason) {
    super(`Capture failed: ${reason}`);
    this.name = "CaptureFailedError";
  }
}

/** The one SDK method parseCapture needs, so tests can pass a fake. */
export type CaptureClient = { beta: { messages: Pick<Anthropic["beta"]["messages"], "parse"> } };

export type CaptureResult = { draft: CaptureDraft; model: string; usage: TokenUsage };

export async function parseCapture(client: CaptureClient, input: CaptureRequest): Promise<CaptureResult> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (input.image) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: input.image.media_type, data: input.image.data },
    });
  }
  content.push({ type: "text", text: input.text ?? "Log what is in this photo." });

  const response = await client.beta.messages.parse({
    model: CAPTURE_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: CAPTURE_SYSTEM_PROMPT,
    output_config: { effort: "high", format: zodOutputFormat(CaptureDraftSchema) },
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") throw new CaptureFailedError("refusal");
  if (response.stop_reason === "max_tokens") throw new CaptureFailedError("truncated");
  const draft = response.parsed_output;
  if (!draft) throw new CaptureFailedError("unparseable");
  if (!isCoherentDraft(draft)) throw new CaptureFailedError("incoherent");

  return { draft, model: response.model, usage: response.usage };
}
