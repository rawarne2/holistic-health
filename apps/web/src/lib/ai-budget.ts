import { UnusableAnswerError, type Spent } from "@hh/ai";
import { usageOf, type UsageAmounts } from "@/lib/usage";
import type { AuthedUser } from "@/lib/auth";
import { DbError, errorKind } from "@/lib/db-error";

/**
 * How many AI calls one person may make in any 24 hours, so no time zone is needed. A meal photo is two calls (reading
 * it, then choosing the foods) and each answered question is one, so a full day of logging stays far below this.
 * AI_DAILY_CALLS overrides it. Calls are counted, not cost: a call's cost is only known once it has been made.
 */
export const DEFAULT_DAILY_CALLS = 200;

/**
 * The calls that count, by their name in `ai_usage.route`; `reserve_ai_call` in the database has the same list.
 * The coach's are left out on purpose: a message must always get its safety check and its fixed reply, however much AI
 * was used that day, and its model runs locally at no cost.
 */
export type BudgetedRoute = "capture" | "label" | "modify" | "rerank";

export type BudgetDeps = {
  /** Counts a call before it is made: its id, or null when the user has none left. */
  reserveCall: (user: AuthedUser, route: BudgetedRoute) => Promise<number | null>;
  /** Fills in what a reserved call used. */
  fillUsage: (user: AuthedUser, callId: number, amounts: UsageAmounts) => Promise<void>;
};

/** No AI call was made: none are left ("over"), or it could not be counted ("unknown"). */
export class DailyBudgetError extends Error {
  constructor(readonly reason: "over" | "unknown") {
    super(`Daily AI budget: ${reason}`);
    this.name = "DailyBudgetError";
  }
}

/** The largest integer the database takes. Past it every reservation would fail, and with it every AI call. */
const MOST_CALLS = 2_147_483_647;

/** The limit from AI_DAILY_CALLS: a whole number, where 0 turns these AI features off. Anything else is the default. */
export function dailyCallLimit(value: string | undefined): number {
  const limit = Number(value?.trim() || NaN);
  return Number.isInteger(limit) && limit >= 0 ? Math.min(limit, MOST_CALLS) : DEFAULT_DAILY_CALLS;
}

export async function reserveCall({ supabase }: AuthedUser, route: BudgetedRoute, model: string): Promise<number | null> {
  const { data, error } = await supabase.rpc("reserve_ai_call", {
    p_route: route,
    p_model: model,
    p_limit: dailyCallLimit(process.env.AI_DAILY_CALLS),
  });
  if (error) throw new DbError(error);
  return data as number | null;
}

export async function fillUsage({ supabase }: AuthedUser, callId: number, amounts: UsageAmounts): Promise<void> {
  const { error } = await supabase.rpc("fill_ai_call", {
    p_id: callId,
    p_model: amounts.model,
    p_input_tokens: amounts.input_tokens,
    p_output_tokens: amounts.output_tokens,
    p_cache_read_tokens: amounts.cache_read_tokens,
    p_cost_usd: amounts.cost_usd,
  });
  if (error) throw new DbError(error);
}

/**
 * Makes one AI call, counted before it starts, so calls made at once cannot slip past the limit and one that times out
 * still counts. With no reservation there is no call. That includes a database that cannot be reached: nothing can be
 * logged then either, and going on would leave a way around the limit.
 */
export async function callWithinBudget<T extends Spent>(
  deps: BudgetDeps,
  user: AuthedUser,
  route: BudgetedRoute,
  call: () => Promise<T>,
): Promise<T> {
  let callId: number | null;
  try {
    callId = await deps.reserveCall(user, route);
  } catch (error) {
    console.error("Could not count an AI call:", route, errorKind(error));
    throw new DailyBudgetError("unknown");
  }
  if (callId === null) throw new DailyBudgetError("over");

  // Never throws: the call is counted already, and losing this detail must not take the answer away.
  const fill = async (used: Spent) => {
    try {
      await deps.fillUsage(user, callId, usageOf(used));
    } catch (error) {
      console.error("Could not fill in AI usage:", route, errorKind(error));
    }
  };
  try {
    const result = await call();
    await fill(result);
    return result;
  } catch (error) {
    if (error instanceof UnusableAnswerError && error.spent) await fill(error.spent);
    throw error;
  }
}

/** The response for a call the budget stopped, or null for any other error. */
export function budgetRefusal(error: unknown): Response | null {
  if (!(error instanceof DailyBudgetError)) return null;
  return error.reason === "over"
    ? Response.json({ error: "daily_limit" }, { status: 429 })
    : Response.json({ error: "ai_unavailable" }, { status: 502 });
}
