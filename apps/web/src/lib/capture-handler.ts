import { CaptureFailedError, type CaptureResult } from "@hh/ai";
import { CaptureRequestSchema, type CaptureRequest } from "@hh/shared";
import { handleAiRoute, type AiRouteDeps } from "@/lib/ai-handler";

export type { UsageRow } from "@/lib/ai-handler";

export type CaptureDeps = AiRouteDeps & {
  parse: (input: CaptureRequest) => Promise<CaptureResult>;
};

export function handleCapture(request: Request, deps: CaptureDeps): Promise<Response> {
  return handleAiRoute(request, deps, {
    route: "capture",
    schema: CaptureRequestSchema,
    run: deps.parse,
    describeFailure: (error) =>
      error instanceof CaptureFailedError ? { error: "capture_failed", reason: error.reason } : null,
  });
}
