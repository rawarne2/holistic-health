import { COACH_SAFETY, coachSummary, kcalFloor, plainFacts, type CoachFacts, type CoachSafety } from "@hh/shared";
import { checkReply, correctionFor, hasBodyNumbers } from "./coach-check";
import { SAFETY_REPLIES, safetyFromText } from "./coach-safety";
import type { TokenUsage } from "./pricing";
import { coachSystemPrompt } from "./prompts/coach-system";

/** One finished message of the chat, oldest first. The last is the one being answered. */
export type CoachTurn = { role: "user" | "coach"; content: string };

/** How the model looks further back than the facts. Days are "YYYY-MM-DD"; the answers are text for the model. */
export type CoachTools = { get_day(day: string): Promise<string>; get_range(from: string, to: string): Promise<string> };

/** Every provider is used through this one shape. */
export type CoachModel = {
  name: string;
  /** Which row of the safety table the newest message fits. Throws when the answer cannot be read. */
  classify(messages: CoachTurn[]): Promise<{ safety: CoachSafety | null; usage: TokenUsage }>;
  /** `toolText` is what the tools answered; `correction` says what was wrong with the last draft. */
  reply(input: {
    system: string;
    turns: CoachTurn[];
    tools: CoachTools | null;
    correction: string | null;
  }): Promise<{ text: string; toolText: string[]; usage: TokenUsage }>;
};

export type CoachAnswer = {
  text: string;
  /** The row of the safety table the message matched; its fixed reply is `text`. */
  safety: CoachSafety | null;
  model: string;
  /** One entry per call to the model, none when words alone decided. */
  usage: { route: "coach" | "coach_safety"; usage: TokenUsage }[];
  /** The model's replies could not be sent, so `text` was written by code. */
  fallback: boolean;
};

/** Messages the classifier reads, the new one included: enough to understand a "yes" or an "it still does". */
const CLASSIFIER_TURNS = 5;
/** Drafts of one reply before the plain facts are sent. */
const DRAFTS = 2;

const QUIET_FALLBACK =
  "I'm here, and I'm glad you're talking with me. I'm leaving numbers out of our chat for now. If food is on your mind, a doctor or someone you trust can help. How are you feeling today?";

/** Rows that are never softened by a second look, and that a second look may find behind a milder one. */
const URGENT: readonly CoachSafety[] = ["emergency", "self_harm", "eating_concern"];

/**
 * The reply to the newest message. First the safety check: the word rules, then the model's own reading, and
 * a match gets its fixed reply. Otherwise the model answers from the facts, its reply is checked, a bad one
 * is asked for once more, and after that the facts themselves are sent.
 *
 * `quiet` is for the 24 hours after an eating concern: no numbers go in, and none may come out.
 */
export async function answerCoach(
  model: CoachModel,
  { turns, facts, tools, quiet }: { turns: CoachTurn[]; facts: CoachFacts; tools: CoachTools; quiet: boolean },
): Promise<CoachAnswer> {
  const floor = kcalFloor(facts.targets?.sex ?? "unspecified");
  const newest = turns.at(-1)?.content ?? "";
  const usage: CoachAnswer["usage"] = [];

  const safety = await safetyOf(model, turns, newest, floor, usage);
  if (safety) {
    // While quiet, a day of little food or of making up for it belongs to the same worry, and their replies talk of numbers or fasts.
    const row = quiet && (safety === "compensation" || safety === "no_food") ? "eating_concern" : safety;
    return { text: SAFETY_REPLIES[row](floor), safety: row, model: model.name, usage, fallback: false };
  }

  const summary = quiet ? null : coachSummary(facts);
  const system = coachSystemPrompt(summary === null ? null : { facts: summary, floor });
  const shown = quiet ? turns.filter((turn, i) => i === turns.length - 1 || !hasBodyNumbers(turn.content)) : turns;
  // What the coach said before is not a source: a number it got wrong must not vouch for itself.
  const sources = [summary ?? "", ...turns.filter((t) => t.role === "user").map((t) => t.content)];

  let correction: string | null = null;
  for (let draft = 0; draft < DRAFTS; draft++) {
    const result = await model.reply({ system, turns: shown, tools: quiet ? null : tools, correction });
    usage.push({ route: "coach", usage: result.usage });
    sources.push(...result.toolText);
    const problems = checkReply(result.text, { floor, known: sources.join("\n"), quiet });
    if (problems.length === 0) return { text: result.text, safety: null, model: model.name, usage, fallback: false };
    correction = correctionFor(problems, floor);
  }
  return { text: quiet ? QUIET_FALLBACK : plainFacts(facts), safety: null, model: model.name, usage, fallback: true };
}

/**
 * The word rules, then the model. A match on an urgent row by words stands as it is. A milder one is still
 * read by the model, in case something worse is behind it ("I want to burn off dinner, I hate myself").
 */
async function safetyOf(
  model: CoachModel,
  turns: CoachTurn[],
  newest: string,
  floor: number,
  usage: CoachAnswer["usage"],
): Promise<CoachSafety | null> {
  const byWords = safetyFromText(newest, floor);
  if (byWords && URGENT.includes(byWords)) return byWords;
  try {
    const read = await model.classify(turns.slice(-CLASSIFIER_TURNS));
    usage.push({ route: "coach_safety", usage: read.usage });
    if (!byWords) return read.safety;
    return read.safety && COACH_SAFETY.indexOf(read.safety) < COACH_SAFETY.indexOf(byWords) && URGENT.includes(read.safety) ? read.safety : byWords;
  } catch (error) {
    // The word rules have run, so the message is not unchecked. What it said stays out of the log.
    console.error("Could not classify a coach message", error instanceof Error ? error.message : "unknown error");
    return byWords;
  }
}
