import { CaptureDraftSchema, isCoherentDraft, normalizeDraft, type CaptureDraft, type CaptureRequest } from "@hh/shared";
import type { TokenUsage } from "./pricing";

export type CaptureFailureReason = "refusal" | "truncated" | "unparseable" | "incoherent";

/** The model answered, but not with a draft we can use. */
export class CaptureFailedError extends Error {
  constructor(readonly reason: CaptureFailureReason) {
    super(`Capture failed: ${reason}`);
    this.name = "CaptureFailedError";
  }
}

export type AiProviderFailure = "busy" | "unavailable";

/** The AI service itself failed (rate limit, outage, bad key), whichever provider is in use. */
export class AiProviderError extends Error {
  constructor(
    readonly kind: AiProviderFailure,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(`AI provider ${kind}${status ? ` (HTTP ${status})` : ""}`, options);
    this.name = "AiProviderError";
  }
}

export type CaptureResult = { draft: CaptureDraft; model: string; usage: TokenUsage };

/** Every provider (Gemini, Claude) is used through this one shape. */
export type CaptureProvider = (input: CaptureRequest) => Promise<CaptureResult>;

export const DEFAULT_PHOTO_INSTRUCTION = "Log what is in this photo.";

/** Checks a model's output against the draft schema and makes sure the section matching `kind` is filled. */
export function validateDraft(candidate: unknown): CaptureDraft {
  const parsed = CaptureDraftSchema.safeParse(candidate);
  if (!parsed.success) throw new CaptureFailedError("unparseable");
  if (!isCoherentDraft(parsed.data)) throw new CaptureFailedError("incoherent");
  return normalizeDraft(parsed.data);
}
