import { AiProviderError, estimateCostUsd, UnusableAnswerError, type Spent, type TokenUsage } from "@hh/ai";
import type { z } from "zod";
import { budgetRefusal, type BudgetedDeps } from "@/lib/ai-budget";
import type { AuthedUser } from "@/lib/auth";

export type UsageRow = {
  route: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cost_usd: number | null;
};

export type AiRouteDeps = {
  authenticate: (request: Request) => Promise<AuthedUser | null>;
  recordUsage: (user: AuthedUser, row: UsageRow) => Promise<void>;
};

type AiRouteSpec<Input, Draft> = {
  /** Name recorded in ai_usage.route. */
  route: string;
  schema: z.ZodType<Input>;
  run: (input: Input) => Promise<{ draft: Draft; model: string; usage: TokenUsage }>;
  /** Turns a "the model answered, but unusably" error into the response body; null for any other error. */
  describeFailure: (error: unknown) => { error: string; reason: string } | null;
  /** Extra response fields worked out after the draft (for example database matches). Must not throw. */
  extend?: (user: AuthedUser, input: Input, result: { draft: Draft; model: string }) => Promise<Record<string, unknown>>;
};

/**
 * The signed-in caller and their validated body, or the error response: 401 when not signed in,
 * 400 for a body that is not JSON or does not fit `schema`.
 */
export async function authedInput<Input>(
  request: Request,
  deps: Pick<AiRouteDeps, "authenticate">,
  schema: z.ZodType<Input>,
): Promise<{ user: AuthedUser; input: Input } | Response> {
  const user = await deps.authenticate(request);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid_request", detail: parsed.error.issues[0]?.message }, { status: 400 });
  }
  return { user, input: parsed.data };
}

/**
 * The steps every AI route shares: check the caller is signed in, validate the body, check the daily
 * budget, call the model, map failures to HTTP statuses, and record tokens and cost without ever
 * losing the draft.
 */
export async function handleAiRoute<Input, Draft>(
  request: Request,
  deps: BudgetedDeps,
  spec: AiRouteSpec<Input, Draft>,
): Promise<Response> {
  const accepted = await authedInput(request, deps, spec.schema);
  if (accepted instanceof Response) return accepted;
  const { user, input } = accepted;
  const refusal = await budgetRefusal(deps, user);
  if (refusal) return refusal;

  let result: Awaited<ReturnType<typeof spec.run>>;
  try {
    result = await spec.run(input);
  } catch (error) {
    await recordUnusableAnswer(deps, user, spec.route, error);
    const failure = spec.describeFailure(error);
    if (failure) return Response.json(failure, { status: 422 });
    if (error instanceof AiProviderError) {
      console.error("AI provider error", spec.route, error.kind, error.status ?? "", error.cause ?? error.message);
      return error.kind === "busy"
        ? Response.json({ error: "busy" }, { status: 429 })
        : Response.json({ error: "ai_unavailable" }, { status: 502 });
    }
    throw error;
  }

  await recordAiUsage(deps, user, spec.route, result);

  const extra = spec.extend ? await spec.extend(user, input, result) : {};
  return Response.json({ draft: result.draft, ...extra });
}

/**
 * Records one AI call's tokens and list-price cost in ai_usage under `route`. Never throws: the
 * user already has their answer, and a failed usage write must not take it away.
 */
export async function recordAiUsage(
  deps: Pick<AiRouteDeps, "recordUsage">,
  user: AuthedUser,
  route: string,
  result: Spent,
): Promise<void> {
  try {
    await deps.recordUsage(user, {
      route,
      model: result.model,
      input_tokens: result.usage.input_tokens,
      output_tokens: result.usage.output_tokens,
      cache_read_tokens: result.usage.cache_read_input_tokens ?? 0,
      cost_usd: estimateCostUsd(result.model, result.usage),
    });
  } catch (error) {
    console.error("Could not record AI usage", route, error);
  }
}

/** Records a call whose answer was unusable: it was made and used tokens, so it counts like any other. */
export async function recordUnusableAnswer(
  deps: Pick<AiRouteDeps, "recordUsage">,
  user: AuthedUser,
  route: string,
  error: unknown,
): Promise<void> {
  if (error instanceof UnusableAnswerError && error.spent) await recordAiUsage(deps, user, route, error.spent);
}
