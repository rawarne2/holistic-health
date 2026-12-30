import type { CoachTurn } from "@hh/ai";
import type { CoachMessage, CoachSafety } from "@hh/shared";
import type { AuthedUser } from "@/lib/auth";
import { DbError } from "@/lib/db-error";

type SavedMessage = Pick<CoachMessage, "content" | "created_at">;
type SavedReply = Pick<CoachMessage, "id" | "status" | "updated_at">;
/** One try at writing a reply. The reply row's `updated_at` stays `startedAt` until this try or a newer one changes it. */
export type Attempt = { replyId: string; startedAt: string };
type Outcome = Pick<CoachMessage, "content" | "safety"> & { status: "done" | "failed" };

const UNIQUE_VIOLATION = "23505";

const pendingReply = (messageId: string, replyId: string, created_at: string, updated_at: string) => ({
  id: replyId,
  role: "coach",
  content: "",
  status: "pending",
  reply_to: messageId,
  created_at,
  updated_at,
});

/** Inserts rows, all or none. False when the message or its reply is already there, or another reply is pending. */
async function insertNew(user: AuthedUser, rows: object[]): Promise<boolean> {
  const { error } = await user.supabase.from("coach_messages").insert(rows);
  if (error?.code === UNIQUE_VIOLATION) return false;
  if (error) throw new DbError(error);
  return true;
}

/** The `coach_messages` table as the signed-in user, so row-level security applies. Times are ISO strings. */
export const coachMessages = {
  /** Your message and its reply, each null when there is none. */
  async find(user: AuthedUser, id: string): Promise<{ message: SavedMessage | null; reply: SavedReply | null }> {
    const { data, error } = await user.supabase
      .from("coach_messages")
      .select("id, role, content, status, reply_to, created_at, updated_at")
      .or(`id.eq.${id},reply_to.eq.${id}`);
    if (error) throw new DbError(error);
    return {
      message: data.find((row) => row.id === id && row.role === "user") ?? null,
      reply: data.find((row) => row.reply_to === id) ?? null,
    };
  },

  /** Whether the reply to a message other than `id` has been pending only since `since`. */
  async answeringOther(user: AuthedUser, id: string, since: string): Promise<boolean> {
    const { data, error } = await user.supabase
      .from("coach_messages")
      .select("id")
      .eq("status", "pending")
      .neq("reply_to", id)
      .gt("updated_at", since)
      .limit(1);
    if (error) throw new DbError(error);
    return data.length > 0;
  },

  /** Saves a message and its pending reply together. False when it is already there, or another reply is pending. */
  add(user: AuthedUser, { id, text }: { id: string; text: string }, replyId: string, at: string): Promise<boolean> {
    const justAfter = new Date(Date.parse(at) + 1).toISOString();
    return insertNew(user, [
      { id, role: "user", content: text, status: "done", reply_to: null, created_at: at, updated_at: at },
      pendingReply(id, replyId, justAfter, at),
    ]);
  },

  /** A pending reply for a saved message that has none. False when it has one after all, or another is pending. */
  addReply(user: AuthedUser, messageId: string, replyId: string, at: string): Promise<boolean> {
    return insertNew(user, [pendingReply(messageId, replyId, at, at)]);
  },

  /**
   * Fails replies to messages other than `id` that have been pending since `cutoff` or before. The database allows
   * one pending reply, so a lost one would block every later message.
   */
  async failLost(user: AuthedUser, id: string, cutoff: string, at: string): Promise<void> {
    const { error } = await user.supabase
      .from("coach_messages")
      .update({ status: "failed", updated_at: at })
      .eq("status", "pending")
      .neq("reply_to", id)
      .lte("updated_at", cutoff);
    if (error) throw new DbError(error);
  },

  /** Sets a reply back to pending for another try. False when it is no longer as `seen`, or another reply is pending. */
  async claim(user: AuthedUser, seen: SavedReply, at: string): Promise<boolean> {
    const { data, error } = await user.supabase
      .from("coach_messages")
      .update({ status: "pending", content: "", safety: null, updated_at: at })
      .eq("id", seen.id)
      .eq("status", seen.status)
      .eq("updated_at", seen.updated_at)
      .select("id");
    if (error?.code === UNIQUE_VIOLATION) return false;
    if (error) throw new DbError(error);
    return data.length > 0;
  },

  /** Ends an attempt. False, with nothing written, when a newer try has taken over or the chat was cleared. */
  async finish(user: AuthedUser, { replyId, startedAt }: Attempt, outcome: Outcome, at: string): Promise<boolean> {
    const { data, error } = await user.supabase
      .from("coach_messages")
      .update({ ...outcome, updated_at: at })
      .eq("id", replyId)
      .eq("status", "pending")
      .eq("updated_at", startedAt)
      .select("id");
    if (error) throw new DbError(error);
    return data.length > 0;
  },

  async setSafety(user: AuthedUser, id: string, safety: CoachSafety): Promise<void> {
    const { error } = await user.supabase.from("coach_messages").update({ safety }).eq("id", id);
    if (error) throw new DbError(error);
  },

  /** The newest `limit` finished messages from before `at`, oldest first. */
  async before(user: AuthedUser, at: string, limit: number): Promise<CoachTurn[]> {
    const { data, error } = await user.supabase
      .from("coach_messages")
      .select("role, content")
      .eq("status", "done")
      .lt("created_at", at)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new DbError(error);
    return data.map(({ role, content }) => ({ role, content })).reverse();
  },

  /** Starts, or starts again, the quiet hours. Kept apart from the messages, so clearing the chat does not end them. */
  async noteEatingConcern(user: AuthedUser, at: string): Promise<void> {
    const { error } = await user.supabase.from("coach_state").upsert({ user_id: user.userId, eating_concern_at: at });
    if (error) throw new DbError(error);
  },

  async eatingConcernSince(user: AuthedUser, since: string): Promise<boolean> {
    const { data, error } = await user.supabase
      .from("coach_state")
      .select("user_id")
      .gte("eating_concern_at", since)
      .limit(1);
    if (error) throw new DbError(error);
    return data.length > 0;
  },
};

export type CoachMessages = typeof coachMessages;
