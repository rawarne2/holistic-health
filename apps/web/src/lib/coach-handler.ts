import type { CoachAnswer, CoachTools, CoachTurn } from "@hh/ai";
import { COACH_LIMITS, CoachRequestSchema, QUIET_HOURS_MS, type CoachFacts } from "@hh/shared";
import { authedInput, type AiRouteDeps } from "@/lib/ai-handler";
import type { AuthedUser } from "@/lib/auth";
import type { Attempt, CoachMessages } from "@/lib/coach-messages";
import { errorKind } from "@/lib/db-error";
import { usageOf, type UsageRow } from "@/lib/usage";

/** The longest reply `coach_messages` holds. */
const REPLY_LENGTH = 4000;
/** The longest a whole answer may take. Under `stuckMs`, so work stops before the app offers Try again. */
const ANSWER_MS = 170_000;
/** Each try starts again from what is saved, after another request changed it first. */
const SAVE_TRIES = 3;

type AnswerInput = { turns: CoachTurn[]; facts: CoachFacts; tools: CoachTools; quiet: boolean };

export type CoachDeps = Pick<AiRouteDeps, "authenticate"> & {
  /** Outside the daily AI budget: a message always gets its safety check. */
  recordUsage: (user: AuthedUser, row: UsageRow) => Promise<void>;
  hasConsent: (user: AuthedUser) => Promise<boolean>;
  messages: CoachMessages;
  loadFacts: (user: AuthedUser, timeZone: string, now: Date) => Promise<CoachFacts>;
  tools: (user: AuthedUser, timeZone: string, facts: CoachFacts) => CoachTools;
  /** `deadline` aborts when the whole answer has taken too long. */
  answer: (input: AnswerInput, deadline: AbortSignal) => Promise<CoachAnswer>;
  /** Runs work once the response has been sent. */
  after: (work: () => Promise<void>) => void;
  now: () => Date;
};

/** The reply to write: which row, for which message as it was saved. */
type Job = { attempt: Attempt; message: { id: string; content: string; created_at: string }; timeZone: string };

const ago = (now: Date, ms: number): string => new Date(now.getTime() - ms).toISOString();

/**
 * Saves the message with a pending reply, or sets a failed or lost reply back to pending.
 * "nothing" when its reply is there or being written; "busy" when another message's is being written. The database
 * settles requests made at once: it refuses a second pending reply, and the next try sees why.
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
    const cutoff = ago(time, COACH_LIMITS.stuckMs);
    const lost = reply?.status === "pending" && Date.parse(reply.updated_at) <= Date.parse(cutoff);
    if (reply && reply.status !== "failed" && !lost) return "nothing";
    if (await messages.answeringOther(user, id, cutoff)) return "busy";
    await messages.failLost(user, id, cutoff, startedAt);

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
  if (await messages.answeringOther(user, id, ago(now(), COACH_LIMITS.stuckMs))) return "busy";
  throw new Error("The message kept changing while it was being saved");
}

/** Runs `work` for at most `ms`, then aborts its signal and fails, whether or not the work stops. */
async function within<T>(ms: number, work: (deadline: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new DOMException("The answer took too long", "TimeoutError"));
      controller.abort();
    }, ms);
  });
  try {
    return await Promise.race([work(controller.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** Everything the coach needs, read as the user, and then its answer. */
async function findAnswer(deps: CoachDeps, user: AuthedUser, { message, timeZone }: Job, deadline: AbortSignal): Promise<CoachAnswer> {
  const { messages } = deps;
  const time = deps.now();
  const [facts, earlier, quiet] = await Promise.all([
    deps.loadFacts(user, timeZone, time),
    messages.before(user, message.created_at, COACH_LIMITS.history - 1),
    messages.eatingConcernSince(user, ago(time, QUIET_HOURS_MS)),
  ]);
  const turns: CoachTurn[] = [...earlier, { role: "user", content: message.content }];
  return deps.answer({ turns, facts, tools: deps.tools(user, timeZone, facts), quiet }, deadline);
}

/** Records one AI call. Never throws: a failed usage write must not take the reply away. */
async function recordCall({ recordUsage }: CoachDeps, user: AuthedUser, row: UsageRow): Promise<void> {
  try {
    await recordUsage(user, row);
  } catch (error) {
    console.error("Could not record AI usage:", row.route, errorKind(error));
  }
}

/** Works out the reply and saves it. Never throws: whatever goes wrong, the reply ends as failed. */
async function writeReply(deps: CoachDeps, user: AuthedUser, job: Job): Promise<void> {
  const { messages, now } = deps;
  const { attempt, message } = job;
  try {
    const { text, safety, eatingConcern, model, usage } = await within(ANSWER_MS, (deadline) => findAnswer(deps, user, job, deadline));
    for (const call of usage) await recordCall(deps, user, { route: call.route, ...usageOf({ model, usage: call.usage }) });

    // By characters, as the database counts them, so an emoji is never cut in half.
    const content = Array.from(text.trim()).slice(0, REPLY_LENGTH).join("");
    if (!content) throw new Error("Empty reply");
    // Before the reply: if this cannot be saved, the reply fails and is tried again, so the quiet hours are never lost.
    if (eatingConcern) await messages.noteEatingConcern(user, now().toISOString());
    const kept = await messages.finish(user, attempt, { status: "done", content, safety }, now().toISOString());
    if (kept && safety) await messages.setSafety(user, message.id, eatingConcern ? "eating_concern" : safety);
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
