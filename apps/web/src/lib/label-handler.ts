import { LabelFailedError, type LabelResult } from "@hh/ai";
import { LabelRequestSchema, type LabelRequest } from "@hh/shared";
import type { BudgetedDeps } from "@/lib/ai-budget";
import { handleAiRoute } from "@/lib/ai-handler";

export type LabelDeps = BudgetedDeps & {
  read: (input: LabelRequest) => Promise<LabelResult>;
};

export function handleLabel(request: Request, deps: LabelDeps): Promise<Response> {
  return handleAiRoute(request, deps, {
    route: "label",
    schema: LabelRequestSchema,
    run: deps.read,
    describeFailure: (error) =>
      error instanceof LabelFailedError ? { error: "label_failed", reason: error.reason } : null,
  });
}
