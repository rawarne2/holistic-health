import type { AuthedUser } from "@/lib/auth";
import { DbError } from "@/lib/db-error";

/** Whether the user has allowed AI features (`profiles.ai_consent_at`). */
export async function hasAiConsent({ userId, supabase }: AuthedUser): Promise<boolean> {
  const { data, error } = await supabase.from("profiles").select("ai_consent_at").eq("id", userId).maybeSingle();
  if (error) throw new DbError(error);
  return Boolean(data?.ai_consent_at);
}
