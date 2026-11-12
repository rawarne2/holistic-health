import Anthropic from "@anthropic-ai/sdk";
import { CaptureFailedError, estimateCostUsd, type CaptureResult } from "@hh/ai";
import { CaptureRequestSchema, type CaptureRequest } from "@hh/shared";
import type { AuthedUser } from "@/lib/auth";

export type UsageRow = {
  route: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cost_usd: number | null;
};

export type CaptureDeps = {
  authenticate: (request: Request) => Promise<AuthedUser | null>;
  parse: (input: CaptureRequest) => Promise<CaptureResult>;
  recordUsage: (user: AuthedUser, row: UsageRow) => Promise<void>;
};

export async function handleCapture(request: Request, deps: CaptureDeps): Promise<Response> {
  const user = await deps.authenticate(request);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = CaptureRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid_request", detail: parsed.error.issues[0]?.message }, { status: 400 });
  }

  let result: CaptureResult;
  try {
    result = await deps.parse(parsed.data);
  } catch (error) {
    if (error instanceof CaptureFailedError) {
      return Response.json({ error: "capture_failed", reason: error.reason }, { status: 422 });
    }
    if (error instanceof Anthropic.RateLimitError) {
      return Response.json({ error: "busy" }, { status: 429 });
    }
    if (error instanceof Anthropic.APIError) {
      console.error("Claude API error", error.status, error.message);
      return Response.json({ error: "ai_unavailable" }, { status: 502 });
    }
    throw error;
  }

  // The user already has their draft; a failed usage write must not take it away.
  try {
    await deps.recordUsage(user, {
      route: "capture",
      model: result.model,
      input_tokens: result.usage.input_tokens,
      output_tokens: result.usage.output_tokens,
      cache_read_tokens: result.usage.cache_read_input_tokens ?? 0,
      cost_usd: estimateCostUsd(result.model, result.usage),
    });
  } catch (error) {
    console.error("Could not record AI usage", error);
  }

  return Response.json({ draft: result.draft });
}
