import { AiProviderError, type TokenUsage } from "@hh/ai";
import type { z } from "zod";
import { budgetRefusal, callWithinBudget, type BudgetDeps, type BudgetedRoute } from "@/lib/ai-budget";
import type { AuthedUser } from "@/lib/auth";

export type AiRouteDeps = BudgetDeps & {
  authenticate: (request: Request) => Promise<AuthedUser | null>;
};

type AiRouteSpec<Input, Draft> = {
  /** Name recorded in ai_usage.route. */
  route: BudgetedRoute;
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
 * The steps every AI route shares: check the caller is signed in, validate the body, call the
 * model within the daily budget, and map failures to HTTP statuses.
 */
export async function handleAiRoute<Input, Draft>(
  request: Request,
  deps: AiRouteDeps,
  spec: AiRouteSpec<Input, Draft>,
): Promise<Response> {
  const accepted = await authedInput(request, deps, spec.schema);
  if (accepted instanceof Response) return accepted;
  const { user, input } = accepted;

  let result: Awaited<ReturnType<typeof spec.run>>;
  try {
    result = await callWithinBudget(deps, user, spec.route, () => spec.run(input));
  } catch (error) {
    const refusal = budgetRefusal(error);
    if (refusal) return refusal;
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

  const extra = spec.extend ? await spec.extend(user, input, result) : {};
  return Response.json({ draft: result.draft, ...extra });
}
