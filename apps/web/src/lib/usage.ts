import type { AuthedUser } from "@/lib/auth";
import type { UsageRow } from "@/lib/ai-handler";

/** Saves one AI call's tokens and cost as the signed-in user, so row-level security applies. */
export async function recordUsage(user: AuthedUser, row: UsageRow): Promise<void> {
  const { error } = await user.supabase.from("ai_usage").insert(row);
  if (error) throw new Error(error.message);
}
