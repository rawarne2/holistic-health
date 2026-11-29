import type { AuthedUser } from "@/lib/auth";
import type { CaptureRow } from "@/lib/capture-handler";

/** Saves one capture as the signed-in user (row-level security applies) and returns its id. */
export async function storeCapture(user: AuthedUser, row: CaptureRow): Promise<string> {
  const { data, error } = await user.supabase.from("captures").insert(row).select("id").single();
  if (error) throw new Error(error.message);
  return (data as { id: string }).id;
}
