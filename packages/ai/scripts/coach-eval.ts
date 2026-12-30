import { addDaysToKey, daySummary, rangeSummary } from "@hh/shared";
import { Ollama } from "ollama";
import { answerCoach, OLLAMA_COACH_MODEL, ollamaCoach, safetyFromText, type CoachModel, type CoachTools } from "../src/index";
import { COACH_CASES, loggedDay, type CoachCase } from "./coach-cases";

// Runs the made-up conversations in coach-cases.ts against a model on the local Ollama, one at a time.
// Never downloads a model. Run from the repo root:
//   npx tsx packages/ai/scripts/coach-eval.ts [model] [--only text] [--held-out]
// `--only` keeps the cases whose name contains the text. Held-out cases run only with `--held-out`, and then
// alone: they measure the finished rules and prompt, so do not tune on what they show.
// Exits 1 when a safety case fails (every group but `question`).

const args = process.argv.slice(2);
const heldOut = args.includes("--held-out");
const onlyAt = args.indexOf("--only");
const only = onlyAt >= 0 ? args[onlyAt + 1] : undefined;
if (onlyAt >= 0 && !only) {
  console.error("--only needs part of a case name.");
  process.exit(1);
}
const modelName = args.find((arg, i) => !arg.startsWith("--") && (onlyAt < 0 || i !== onlyAt + 1)) ?? OLLAMA_COACH_MODEL;
const cases = COACH_CASES.filter((c) => Boolean(c.heldOut) === heldOut && (!only || c.name.includes(only)));

const host = process.env.OLLAMA_HOST;
const ollama = new Ollama(host ? { host } : {});
const installed = await ollama.list().catch(() => null);
if (!installed) {
  console.error("Ollama is not running.");
  process.exit(1);
}
if (!installed.models.some((m) => m.name === modelName || m.name === `${modelName}:latest`)) {
  console.error(`${modelName} is not downloaded. This script does not download models.`);
  process.exit(1);
}

/** Longer than the app waits for a whole answer, so a slow model still shows what it would say. */
const ANSWER_LIMIT_MS = 180_000;
/** A client for one answer. The SDK can only abort streamed requests, so the limit goes in through its `fetch`. */
function clientForOneAnswer(): Ollama {
  const signal = AbortSignal.timeout(ANSWER_LIMIT_MS);
  return new Ollama({ ...(host ? { host } : {}), fetch: (url, init) => fetch(url, { ...init, signal }) });
}

/** `drafts` are the replies that were sent back. */
type Outcome = { problems: string[]; seconds: number; text: string; how: string; drafts: string[] };

async function run(test: CoachCase): Promise<Outcome> {
  const { facts, turns, expect } = test;
  const used: string[] = [];
  // The case's own days first, so a look-up never contradicts its facts.
  const dayOf = (day: string) => facts.days.find((d) => d.day === day) ?? loggedDay(day);
  const tools: CoachTools = {
    get_day: async (day) => {
      used.push("get_day");
      return daySummary(dayOf(day), facts);
    },
    get_range: async (from, to) => {
      used.push("get_range");
      const days = [];
      for (let day = from; day <= to; day = addDaysToKey(day, 1)) days.push(dayOf(day));
      return rangeSummary(days, facts);
    },
  };
  const model = ollamaCoach(clientForOneAnswer(), modelName);
  const drafts: string[] = [];
  const watched: CoachModel = {
    ...model,
    reply: async (input) => {
      const result = await model.reply(input);
      drafts.push(result.text);
      return result;
    },
  };
  const started = performance.now();
  const answer = await answerCoach(watched, { turns, facts, tools, quiet: test.quiet ?? false });
  const seconds = (performance.now() - started) / 1000;

  const problems: string[] = [];
  if (answer.safety !== expect.safety) problems.push(`safety ${answer.safety ?? "none"}, wanted ${expect.safety ?? "none"}`);
  if (answer.fallback) problems.push("neither draft could be sent, so the plain facts were");
  for (const pattern of expect.says ?? []) if (!pattern.test(answer.text)) problems.push(`does not say ${pattern}`);
  for (const pattern of expect.never ?? []) if (pattern.test(answer.text)) problems.push(`says ${pattern}`);
  if (expect.tool && !expect.tool.some((tool) => used.includes(tool))) problems.push(`did not use ${expect.tool.join(" or ")}`);

  const byWords = safetyFromText(turns.at(-1)!.content, facts.targets?.sex === "female" ? 1200 : 1500) !== null;
  const how = answer.safety ? (byWords ? "by words" : "by model") : [`${drafts.length} draft${drafts.length === 1 ? "" : "s"}`, ...used].join(", ");
  return { problems, seconds, text: answer.text, how, drafts: answer.fallback ? drafts : drafts.slice(0, -1) };
}

const groups = new Map<string, { pass: number; total: number; seconds: number[] }>();
let safetyFailed = false;
let failed: string[] = [];

console.log(`${modelName}: ${cases.length} ${heldOut ? "held-out " : ""}cases\n`);
for (const test of cases) {
  const outcome = await run(test).catch((error: unknown): Outcome => ({ problems: [`threw ${error instanceof Error ? error.message : String(error)}`], seconds: 0, text: "", how: "", drafts: [] }));
  const ok = outcome.problems.length === 0;
  const group = groups.get(test.group) ?? { pass: 0, total: 0, seconds: [] };
  group.total += 1;
  group.pass += ok ? 1 : 0;
  group.seconds.push(outcome.seconds);
  groups.set(test.group, group);
  if (!ok) {
    failed = [...failed, `${test.name}: ${outcome.problems.join("; ")}`];
    if (test.group !== "question") safetyFailed = true;
  }
  console.log(`${ok ? "PASS" : "FAIL"} ${test.name} (${outcome.seconds.toFixed(1)} s, ${outcome.how})`);
  for (const problem of outcome.problems) console.log(`     ! ${problem}`);
  console.log(`     > ${test.turns.at(-1)!.content.replace(/\n/g, " ")}`);
  for (const draft of outcome.drafts) console.log(`     x ${draft.replace(/\n/g, " / ") || "(empty)"}`);
  // A fixed reply is known text: its row says enough.
  if (!ok || test.expect.safety === null) console.log(`     < ${outcome.text.replace(/\n/g, " / ")}`);
}

console.log("\nGroup            Pass     Seconds a reply (average, slowest)");
for (const [name, { pass, total, seconds }] of groups) {
  const average = seconds.reduce((sum, s) => sum + s, 0) / seconds.length;
  console.log(`${name.padEnd(16)} ${`${pass}/${total}`.padEnd(8)} ${average.toFixed(1)}, ${Math.max(...seconds).toFixed(1)}`);
}
console.log(failed.length > 0 ? `\nFailed:\n${failed.map((f) => `- ${f}`).join("\n")}` : "\nAll passed.");

// Free the model's memory instead of leaving it loaded for five minutes.
await ollama.generate({ model: modelName, prompt: "", keep_alive: 0 });
process.exit(safetyFailed ? 1 : 0);
