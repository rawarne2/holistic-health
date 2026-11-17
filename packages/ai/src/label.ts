import type { LabelDraft, LabelRequest } from "@hh/shared";
import type { TokenUsage } from "./pricing";

export type LabelFailureReason = "not_a_label" | "refusal" | "truncated" | "unparseable";

/** The model answered, but not with a readable nutrition label. */
export class LabelFailedError extends Error {
  constructor(readonly reason: LabelFailureReason) {
    super(`Label read failed: ${reason}`);
    this.name = "LabelFailedError";
  }
}

export type LabelResult = { draft: LabelDraft; model: string; usage: TokenUsage };

export type LabelProvider = (input: LabelRequest) => Promise<LabelResult>;
