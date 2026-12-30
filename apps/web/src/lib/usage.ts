import { estimateCostUsd, type Spent } from "@hh/ai";
import type { AuthedUser } from "@/lib/auth";

/** What one AI call used, as `ai_usage` stores it. */
export type UsageAmounts = {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cost_usd: number | null;
};

export type UsageRow = UsageAmounts & { route: string };

/** One AI call's tokens and list-price cost. */
export const usageOf = ({ model, usage }: Spent): UsageAmounts => ({
  model,
  input_tokens: usage.input_tokens,
  output_tokens: usage.output_tokens,
  cache_read_tokens: usage.cache_read_input_tokens ?? 0,
  cost_usd: estimateCostUsd(model, usage),
});

/** Saves one AI call outside the daily budget (the coach's) as the signed-in user, so row-level security applies. */
export async function recordUsage(user: AuthedUser, row: UsageRow): Promise<void> {
  const { error } = await user.supabase.from("ai_usage").insert(row);
  if (error) throw new Error(error.message);
}
