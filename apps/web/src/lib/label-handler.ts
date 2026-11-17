import { LabelFailedError, type LabelResult } from "@hh/ai";
import { LabelRequestSchema, type LabelRequest } from "@hh/shared";
import { handleAiRoute, type AiRouteDeps } from "@/lib/ai-handler";

export type LabelDeps = AiRouteDeps & {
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
