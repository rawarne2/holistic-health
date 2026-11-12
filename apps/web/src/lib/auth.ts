import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type AuthedUser = { userId: string; supabase: SupabaseClient };

/** Pulls the token out of an "Authorization: Bearer <token>" header. */
export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

/**
 * Verifies the caller's Supabase access token. The returned client sends that
 * token with every query, so row-level security applies as that user.
 */
export async function authenticate(request: Request): Promise<AuthedUser | null> {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return null;

  const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims.sub) return null;
  return { userId: data.claims.sub, supabase };
}
