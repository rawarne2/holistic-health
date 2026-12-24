import type { CoachAnswer, CoachTools, CoachTurn } from "@hh/ai";
import { COACH_LIMITS, CoachRequestSchema, type CoachFacts } from "@hh/shared";
import { authedInput, recordAiUsage, type AiRouteDeps } from "@/lib/ai-handler";
import type { AuthedUser } from "@/lib/auth";
import type { Attempt, CoachMessages } from "@/lib/coach-messages";
import { errorKind } from "@/lib/db-error";

/** The longest reply `coach_messages` holds. */
const REPLY_LENGTH = 4000;
/** After an eating concern, the coach gives no numbers for this long. */
const QUIET_MS = 24 * 60 * 60_000;
/** Each try starts again from what is saved, after another request changed it first. */
const SAVE_TRIES = 3;

export type CoachDeps = AiRouteDeps & {
  hasConsent: (user: AuthedUser) => Promise<boolean>;
  messages: CoachMessages;
  loadFacts: (user: AuthedUser, timeZone: string, now: Date) => Promise<CoachFacts>;
  tools: (user: AuthedUser, timeZone: string, facts: CoachFacts) => CoachTools;
  answer: (input: { turns: CoachTurn[]; facts: CoachFacts; tools: CoachTools; quiet: boolean }) => Promise<CoachAnswer>;
  /** Runs work once the response has been sent. */
  after: (work: () => Promise<void>) => void;
  now: () => Date;
};

/** The reply to write: which row, for which message as it was saved. */
type Job = { attempt: Attempt; message: { id: string; content: string; created_at: string }; timeZone: string };

const ago = (now: Date, ms: number): string => new Date(now.getTime() - ms).toISOString();

/**
 * Saves the message with a pending reply, or sets a failed or lost reply back to pending.
 * "nothing" when its reply is there or being written; "busy" when another message's is being written.
 */
async function saveMessage(
  { messages, now }: CoachDeps,
  user: AuthedUser,
  { id, text }: { id: string; text: string },
): Promise<Omit<Job, "timeZone"> | "nothing" | "busy"> {
  for (let tries = 0; tries < SAVE_TRIES; tries++) {
    const { message, reply } = await messages.find(user, id);
    const time = now();
    const startedAt = time.toISOString();
    const lost = reply?.status === "pending" && time.getTime() - Date.parse(reply.updated_at) >= COACH_LIMITS.stuckMs;
    if (reply && reply.status !== "failed" && !lost) return "nothing";
    if (await messages.answeringOther(user, id, ago(time, COACH_LIMITS.stuckMs))) return "busy";

    const replyId = reply?.id ?? crypto.randomUUID();
    const saved = reply
      ? await messages.claim(user, reply, startedAt)
      : message
        ? await messages.addReply(user, id, replyId, startedAt)
        : await messages.add(user, { id, text }, replyId, startedAt);
    if (saved) {
      const { content, created_at } = message ?? { content: text, created_at: startedAt };
      return { attempt: { replyId, startedAt }, message: { id, content, created_at } };
    }
  }
  throw new Error("The message kept changing while it was being saved");
}

/** Works out the reply and saves it. Never throws: whatever goes wrong, the reply ends as failed. */
async function writeReply(deps: CoachDeps, user: AuthedUser, { attempt, message, timeZone }: Job): Promise<void> {
  const { messages, now } = deps;
  try {
    const time = now();
    const [facts, earlier, quiet] = await Promise.all([
      deps.loadFacts(user, timeZone, time),
      messages.before(user, message.created_at, COACH_LIMITS.history - 1),
      messages.eatingConcernSince(user, ago(time, QUIET_MS)),
    ]);
    const turns: CoachTurn[] = [...earlier, { role: "user", content: message.content }];
    const { text, safety, model, usage } = await deps.answer({ turns, facts, tools: deps.tools(user, timeZone, facts), quiet });
    for (const call of usage) await recordAiUsage(deps, user, call.route, { model, usage: call.usage });

    // By characters, as the database counts them, so an emoji is never cut in half.
    const content = Array.from(text.trim()).slice(0, REPLY_LENGTH).join("");
    if (!content) throw new Error("Empty reply");
    const kept = await messages.finish(user, attempt, { status: "done", content, safety }, now().toISOString());
    if (kept && safety) await messages.setSafety(user, message.id, safety);
  } catch (error) {
    console.error("Could not write a coach reply:", errorKind(error));
    try {
      // Changes nothing when the reply was already saved, or belongs to a newer try.
      await messages.finish(user, attempt, { status: "failed", content: "", safety: null }, now().toISOString());
    } catch (failure) {
      console.error("Could not mark a coach reply as failed:", errorKind(failure));
    }
  }
}

/**
 * Takes a message for the coach: saves it, answers 202, and writes the reply into `coach_messages` afterwards.
 * Sending the same message again never saves it twice; it asks again when its reply failed or was lost.
 */
export async function handleCoach(request: Request, deps: CoachDeps): Promise<Response> {
  const accepted = await authedInput(request, deps, CoachRequestSchema);
  if (accepted instanceof Response) return accepted;
  const { user, input } = accepted;

  try {
    if (!(await deps.hasConsent(user))) return Response.json({ error: "consent_required" }, { status: 403 });
    const job = await saveMessage(deps, user, input);
    if (job === "busy") return Response.json({ error: "busy_replying" }, { status: 409 });
    if (job !== "nothing") deps.after(() => writeReply(deps, user, { ...job, timeZone: input.time_zone }));
  } catch (error) {
    console.error("Could not save a coach message:", errorKind(error));
    return Response.json({ error: "save_failed" }, { status: 502 });
  }
  return Response.json({ id: input.id }, { status: 202 });
}
