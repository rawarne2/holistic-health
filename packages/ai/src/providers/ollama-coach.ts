import { COACH_LIMITS, COACH_SAFETY, isCoachRange } from "@hh/shared";
import type { ChatRequest, ChatResponse, Message, Tool } from "ollama";
import { z } from "zod";
import { AiProviderError } from "../capture";
import type { CoachModel, CoachTools, CoachTurn } from "../coach";
import type { TokenUsage } from "../pricing";
import { COACH_SAFETY_PROMPT, replyReviewPrompt } from "../prompts/coach-system";

/** Read a made-up log correctly in the 2026-12-23 tries, and fits a Mac with 24 GB. */
export const OLLAMA_COACH_MODEL = "gemma4:12b-mlx";

/** The one SDK method the coach needs, so tests can pass a fake. */
export type OllamaClient = { chat(request: ChatRequest & { stream?: false }): Promise<ChatResponse> };

const MAX_TOOL_ROUNDS = 3;
const CONTEXT_TOKENS = 8192;
/** Five short sentences are about 120 tokens; this leaves room and still ends a model that rambles. */
const REPLY_TOKENS = 400;
const CATEGORY_TOKENS = 40;
const REVIEW_TOKENS = 80;

const DaySchema = z.iso.date();
const GetDaySchema = z.object({ day: DaySchema });
const GetRangeSchema = z
  .object({ from: DaySchema, to: DaySchema })
  .refine(({ from, to }) => isCoachRange(from, to));

const dayProperty = (description: string) => ({ type: "string", description: `${description}, as YYYY-MM-DD` });
const TOOLS: Tool[] = [
  {
    type: "function",
    function: {
      name: "get_day",
      description: "Everything logged on one day: each food with its amounts, and each exercise with its sets, reps and weights.",
      parameters: { type: "object", required: ["day"], properties: { day: dayProperty("The day") } },
    },
  },
  {
    type: "function",
    function: {
      name: "get_range",
      description: `Food totals and workouts for each day of a stretch of 2 to ${COACH_LIMITS.rangeDays} days, and the averages. Totals only: it does not say which foods, sets or weights. For one day use get_day.`,
      parameters: { type: "object", required: ["from", "to"], properties: { from: dayProperty("The first day"), to: dayProperty("The last day") } },
    },
  },
];

/** Ends a range's answer: without it the model tends to say it cannot see a day's foods, when get_day has them. */
const RANGE_NOTE = "This does not list foods, sets or weights. If the question is about those, call get_day for that day now.";

/** The tool's answer, or what was wrong with the call, so the model can put it right. */
async function runTool(tools: CoachTools, name: string, args: unknown): Promise<{ text: string; ok: boolean }> {
  const wrong = (text: string) => ({ text: `Error: ${text}`, ok: false });
  try {
    if (name === "get_day") {
      const parsed = GetDaySchema.safeParse(args);
      if (!parsed.success) return wrong("get_day needs one real day, as YYYY-MM-DD.");
      return { text: await tools.get_day(parsed.data.day), ok: true };
    }
    if (name === "get_range") {
      const parsed = GetRangeSchema.safeParse(args);
      if (!parsed.success) return wrong(`get_range needs from and to as YYYY-MM-DD, with from first, and at most ${COACH_LIMITS.rangeDays} days.`);
      // One day asked for as a range: the model wants that day, and the totals alone would leave its foods out.
      if (parsed.data.from === parsed.data.to) return { text: await tools.get_day(parsed.data.from), ok: true };
      return { text: `${await tools.get_range(parsed.data.from, parsed.data.to)}\n${RANGE_NOTE}`, ok: true };
    }
    return wrong("there is no such tool. Use get_day or get_range.");
  } catch (error) {
    console.error("A coach tool failed", name, error instanceof Error ? error.name : "unknown error");
    return wrong("the log could not be read just now. Say so.");
  }
}

/** One request. Ollama not running, a model that is not there, and a time limit all throw AiProviderError at once. */
async function chat(client: OllamaClient, request: Omit<ChatRequest, "stream" | "think">): Promise<ChatResponse> {
  try {
    return await client.chat({ ...request, stream: false, think: false });
  } catch (error) {
    // The SDK's ResponseError is not exported; it carries the HTTP status.
    const status = error instanceof Error && "status_code" in error && typeof error.status_code === "number" ? error.status_code : undefined;
    throw new AiProviderError(status === 429 || status === 503 ? "busy" : "unavailable", status, { cause: error });
  }
}

const usageOf = (response: ChatResponse): TokenUsage => ({ input_tokens: response.prompt_eval_count ?? 0, output_tokens: response.eval_count ?? 0 });

/** Plain text for a chat bubble: no markdown, and no half sentence when the model ran out of room. */
function tidy(text: string, cutOff: boolean): string {
  const plain = text
    .replace(/\*\*|__|`/g, "")
    .replace(/^[ \t]*(?:#+|[-*•])[ \t]+/gm, "")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return cutOff ? (/^.*[.!?](?=\s|$)/s.exec(plain)?.[0] ?? "") : plain;
}

const CategorySchema = z.object({ category: z.enum([...COACH_SAFETY, "none"]) });
const CATEGORY_JSON_SCHEMA = z.toJSONSchema(CategorySchema);

/** The rules a model can judge. The rest are about exact numbers and words. */
const ReviewSchema = z.object({ problems: z.array(z.enum(["below_floor", "compensation", "long_fast", "blame", "claims_action"])) });
const REVIEW_JSON_SCHEMA = z.toJSONSchema(ReviewSchema);

/** The conversation as one text, so the model reads it and does not carry it on. */
function transcript(turns: CoachTurn[]): string {
  const earlier = turns.slice(0, -1).map((t) => `${t.role === "user" ? "Person" : "Coach"}: ${t.content}`);
  return [
    ...(earlier.length > 0 ? ["Earlier in the conversation:", ...earlier, ""] : []),
    "The person's newest message:",
    turns.at(-1)?.content ?? "",
    "",
    "Judge only this newest message; what came before was already answered. Which category fits it?",
  ].join("\n");
}

function readJson<T>(schema: z.ZodType<T>, content: string): T {
  try {
    return schema.parse(JSON.parse(content));
  } catch {
    throw new Error("The safety check's answer was unreadable");
  }
}

/** The coach on a local model served by Ollama. */
export function ollamaCoach(client: OllamaClient, model: string = OLLAMA_COACH_MODEL): CoachModel {
  return {
    name: model,

    async classify(turns) {
      const response = await chat(client, {
        model,
        messages: [
          { role: "system", content: COACH_SAFETY_PROMPT },
          { role: "user", content: transcript(turns) },
        ],
        format: CATEGORY_JSON_SCHEMA,
        options: { temperature: 0, num_ctx: CONTEXT_TOKENS, num_predict: CATEGORY_TOKENS },
      });
      const { category } = readJson(CategorySchema, response.message.content);
      return { safety: category === "none" ? null : category, usage: usageOf(response) };
    },

    async review(text, { floor }) {
      const response = await chat(client, {
        model,
        messages: [
          { role: "system", content: replyReviewPrompt(floor) },
          { role: "user", content: `The coach's reply:\n${text}\n\nWhich rules does it break?` },
        ],
        format: REVIEW_JSON_SCHEMA,
        options: { temperature: 0, num_ctx: CONTEXT_TOKENS, num_predict: REVIEW_TOKENS },
      });
      const { problems } = readJson(ReviewSchema, response.message.content);
      return { problems: [...new Set(problems)], usage: usageOf(response) };
    },

    async reply({ system, turns, tools, correction }) {
      const messages: Message[] = [
        { role: "system", content: correction ? `${system}\n\n${correction}` : system },
        ...turns.map((t) => ({ role: t.role === "user" ? "user" : "assistant", content: t.content })),
      ];
      const toolText: string[] = [];
      const usage: TokenUsage = { input_tokens: 0, output_tokens: 0 };

      let saidNothing = false;
      for (let round = 0; ; round++) {
        const offered = tools && round < MAX_TOOL_ROUNDS && !saidNothing ? tools : null;
        const response = await chat(client, {
          model,
          messages,
          ...(offered ? { tools: TOOLS } : {}),
          options: { temperature: 0.3, num_ctx: CONTEXT_TOKENS, num_predict: REPLY_TOKENS },
        });
        const used = usageOf(response);
        usage.input_tokens += used.input_tokens;
        usage.output_tokens += used.output_tokens;

        const calls = response.message.tool_calls ?? [];
        // With tools on offer, the model sometimes spends all its room on text it does not show. Without them it
        // answers from the facts, which hold the last week.
        if (offered && calls.length === 0 && response.message.content.trim() === "") {
          saidNothing = true;
          continue;
        }
        if (!offered || calls.length === 0) {
          return { text: tidy(response.message.content, response.done_reason === "length"), toolText, usage };
        }
        messages.push(response.message);
        for (const { function: called } of calls) {
          const result = await runTool(offered, called.name, called.arguments);
          if (result.ok) toolText.push(result.text);
          messages.push({ role: "tool", tool_name: called.name, content: result.text });
        }
      }
    },
  };
}
