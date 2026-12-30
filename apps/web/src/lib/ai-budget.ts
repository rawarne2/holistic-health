import type { AiRouteDeps } from "@/lib/ai-handler";
import type { AuthedUser } from "@/lib/auth";
import { DbError, errorKind } from "@/lib/db-error";

/**
 * How many AI calls one person may make in any 24 hours. A meal photo is two calls (reading it, then choosing the
 * foods) and each answered question is one, so a full day of logging stays far below this. AI_DAILY_CALLS overrides it.
 */
export const DEFAULT_DAILY_CALLS = 200;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The `ai_usage` routes that count. The coach's are left out on purpose: a message must always get its safety check
 * and its fixed reply, however much AI was used that day, and its model runs locally at no cost.
 */
const COUNTED_ROUTES = ["capture", "label", "modify", "rerank"];

export type BudgetedDeps = AiRouteDeps & {
  /** Whether the user has used up their AI calls. Fails when that cannot be read. */
  overBudget: (user: AuthedUser) => Promise<boolean>;
};

/** The limit from AI_DAILY_CALLS: a whole number, where 0 turns these AI features off. Anything else is the default. */
export function dailyCallLimit(value: string | undefined): number {
  const limit = Number(value?.trim() || NaN);
  return Number.isInteger(limit) && limit >= 0 ? limit : DEFAULT_DAILY_CALLS;
}

/**
 * Counts the user's AI calls of the last 24 hours, so no time zone is needed and there is no midnight to wait for.
 * Calls, not cost: rows can only be added, so a count cannot be brought down, while a cost is a number that the user's
 * own token could write.
 */
export async function overDailyBudget({ userId, supabase }: AuthedUser, now: Date = new Date()): Promise<boolean> {
  const { count, error } = await supabase
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("route", COUNTED_ROUTES)
    .gte("created_at", new Date(now.getTime() - DAY_MS).toISOString());
  if (error) throw new DbError(error);
  if (count === null) throw new DbError({ message: "No count in the answer" });
  return count >= dailyCallLimit(process.env.AI_DAILY_CALLS);
}

/**
 * Whether the user may make an AI call now. "unknown" when the count cannot be read, which callers treat as no: the
 * call could not be recorded either, and a sign-in about to expire would otherwise be a way around the limit. It takes
 * little away, because nothing can be logged while the database is out of reach.
 */
export async function checkBudget(deps: Pick<BudgetedDeps, "overBudget">, user: AuthedUser): Promise<"ok" | "over" | "unknown"> {
  try {
    return (await deps.overBudget(user)) ? "over" : "ok";
  } catch (error) {
    console.error("Could not read AI usage:", errorKind(error));
    return "unknown";
  }
}

/** The answer that stops an AI call the user may not make now, or null when they may. */
export async function budgetRefusal(deps: Pick<BudgetedDeps, "overBudget">, user: AuthedUser): Promise<Response | null> {
  const budget = await checkBudget(deps, user);
  if (budget === "over") return Response.json({ error: "daily_limit" }, { status: 429 });
  if (budget === "unknown") return Response.json({ error: "ai_unavailable" }, { status: 502 });
  return null;
}
