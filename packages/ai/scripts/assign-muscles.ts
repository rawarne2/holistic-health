import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import type { MuscleId } from "@hh/shared";
import { groupLevelMuscles, type DatasetExercise } from "../../food-import/src/map-exercises";
import {
  AiProviderError,
  assignMusclesWithGemini,
  checkAssignment,
  estimateCostUsd,
  GEMINI_MUSCLES_MODEL,
  MusclesFailedError,
  type CheckedMuscles,
  type MuscleInput,
  type TokenUsage,
} from "../src/index";

// One-time pass: the AI assigns detailed muscles to every exercise in the dataset. Safe to run
// again: it resumes from the progress file and never asks again for an exercise already answered.
// Run from the repo root:
//   npx tsx --env-file=apps/web/.env.local --env-file=supabase/.env.local packages/ai/scripts/assign-muscles.ts
const here = dirname(fileURLToPath(import.meta.url));
const datasetPath = join(here, "..", "..", "food-import", "data", "raw", "exercises.json");
const outputPath = join(here, "..", "..", "food-import", "data", "exercise-muscles.json");
const outDir = join(here, "muscles-out");
const progressPath = join(outDir, "progress.json");
const reviewPath = join(outDir, "exercise-muscles-review.csv");

const BATCH = 25;
const PAUSE_MS = 7_000;
const BUSY_PAUSE_MS = 30_000;
const BUSY_RETRIES = 3;
// The free tier allows 15 requests a minute; retries must not burst past it.
const MAX_CALLS_PER_MINUTE = 14;
const SAMPLE_SIZE = 50;
const SAMPLE_SEED = 6;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const { GEMINI_API_KEY, SUPABASE_URL, SUPABASE_SECRET_KEY, USAGE_USER_ID } = process.env;
if (!GEMINI_API_KEY || !SUPABASE_URL || !SUPABASE_SECRET_KEY || !USAGE_USER_ID) {
  console.error("Set GEMINI_API_KEY in apps/web/.env.local and SUPABASE_URL, SUPABASE_SECRET_KEY, USAGE_USER_ID in supabase/.env.local.");
  process.exit(1);
}
// ai_usage.user_id is a uuid; anything else would make every usage insert fail.
if (!UUID.test(USAGE_USER_ID)) {
  console.error("USAGE_USER_ID in supabase/.env.local is not a user id (expected a uuid from auth.users).");
  process.exit(1);
}
const gemini = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

/** An ai_usage row without its user id and route, which are added when the row is inserted. */
type UsageRow = { model: string; input_tokens: number; output_tokens: number; cache_read_tokens: number; cost_usd: number };

type PendingUsage = { batch: string; row: UsageRow };

type Progress = {
  results: Record<string, CheckedMuscles>;
  tokens: { input: number; output: number; cache_read: number };
  cost_usd: number;
  /** Usage rows saved but not yet inserted; any left over are inserted at the start of the next run. */
  pending_usage: PendingUsage[];
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function loadProgress(): Progress {
  if (!existsSync(progressPath)) return { results: {}, tokens: { input: 0, output: 0, cache_read: 0 }, cost_usd: 0, pending_usage: [] };
  return JSON.parse(readFileSync(progressPath, "utf8")) as Progress;
}

/** Writes a temp file beside the progress file and renames it over, so a crash never leaves half a file. */
function saveProgress(progress: Progress) {
  const temp = `${progressPath}.tmp`;
  writeFileSync(temp, `${JSON.stringify(progress, null, 2)}\n`);
  renameSync(temp, progressPath);
}

/**
 * Inserts the batch's ai_usage row once: the route names the batch, so a row already stored for it
 * (an insert that committed before the pending entry was cleared) counts as done. Tries twice.
 * The error code is printed, never the message, which can echo the user id.
 */
async function recordUsage({ batch, row }: PendingUsage): Promise<boolean> {
  const route = `exercise-muscles:${batch}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const existing = await supabase.from("ai_usage").select("id").eq("user_id", USAGE_USER_ID).eq("route", route).limit(1);
    if (existing.error) {
      console.log(`batch ${batch}: ai_usage lookup failed (code ${existing.error.code})`);
      continue;
    }
    if (existing.data.length > 0) return true;
    const { error } = await supabase.from("ai_usage").insert({ ...row, route, user_id: USAGE_USER_ID });
    if (!error) return true;
    console.log(`batch ${batch}: ai_usage insert failed (code ${error.code})`);
  }
  return false;
}

/** Deterministic random numbers in [0, 1), so the review sample is the same on every run. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sample<T>(items: T[], size: number, seed: number): T[] {
  const random = seededRandom(seed);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, size);
}

const csvField = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

function printSummary(results: CheckedMuscles[], progress: Progress) {
  const count = (confidence: CheckedMuscles["confidence"]) => results.filter((result) => result.confidence === confidence).length;
  const totalTokens = progress.tokens.input + progress.tokens.output + progress.tokens.cache_read;
  console.log(
    `high ${count("high")} | medium ${count("medium")} | low ${count("low")} | flagged ${results.filter((result) => result.review).length} | fallback ${results.filter((result) => result.fallback).length}`,
  );
  console.log(
    `tokens ${totalTokens} (in ${progress.tokens.input}, out ${progress.tokens.output}, cache read ${progress.tokens.cache_read}) | list-price cost USD ${progress.cost_usd.toFixed(6)}`,
  );
  console.log(
    progress.pending_usage.length === 0
      ? "ai_usage: every batch recorded"
      : `ai_usage: insert failed for batches ${progress.pending_usage.map((entry) => entry.batch).join(", ")}`,
  );
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const exercises = (JSON.parse(readFileSync(datasetPath, "utf8")) as DatasetExercise[]).sort(byId);
const groupSecondary = new Map<string, MuscleId[]>();
const inputs: MuscleInput[] = exercises.map((ex) => {
  const group = groupLevelMuscles(ex);
  groupSecondary.set(ex.id, group.secondary);
  return {
    id: ex.id,
    name: ex.name.trim(),
    equipment: ex.equipment,
    body_part: ex.body_part,
    target: ex.target,
    secondary_muscles: ex.secondary_muscles,
    group_main: group.main,
  };
});

mkdirSync(outDir, { recursive: true });
const progress = loadProgress();
for (const entry of [...progress.pending_usage]) {
  if (!(await recordUsage(entry))) continue;
  progress.pending_usage = progress.pending_usage.filter((queued) => queued !== entry);
  saveProgress(progress);
}

const pending = inputs.filter((input) => !progress.results[input.id]);
console.log(`${inputs.length} exercises, ${inputs.length - pending.length} already done, ${pending.length} to go`);
const callTimes: number[] = [];
/** Waits until fewer than MAX_CALLS_PER_MINUTE calls were made in the last 60 s. */
async function waitForRateLimit() {
  for (;;) {
    const now = Date.now();
    while (callTimes.length > 0 && now - callTimes[0]! >= 60_000) callTimes.shift();
    if (callTimes.length < MAX_CALLS_PER_MINUTE) break;
    await sleep(60_000 - (now - callTimes[0]!) + 100);
  }
  callTimes.push(Date.now());
}

/** Adds a call's tokens and cost to the totals and queues its ai_usage row; the caller saves, then inserts. */
function addUsage(batch: string, model: string, usage: TokenUsage): PendingUsage {
  const row: UsageRow = {
    model,
    input_tokens: usage.input_tokens,
    output_tokens: usage.output_tokens,
    cache_read_tokens: usage.cache_read_input_tokens ?? 0,
    cost_usd: estimateCostUsd(model, usage) ?? 0,
  };
  progress.tokens.input += row.input_tokens;
  progress.tokens.output += row.output_tokens;
  progress.tokens.cache_read += row.cache_read_tokens;
  progress.cost_usd += row.cost_usd;
  const entry = { batch, row };
  progress.pending_usage.push(entry);
  return entry;
}

let calls = 0;
for (let start = 0; start < pending.length; start += BATCH) {
  const batch = pending.slice(start, start + BATCH);
  const label = `${batch[0]!.id}-${batch.at(-1)!.id}`;
  let checked: CheckedMuscles[] | null = null;
  let failure: string | null = null;
  let spent: { model: string; usage: TokenUsage } | null = null;

  for (let attempt = 0; checked === null && failure === null; attempt++) {
    await sleep(attempt > 0 ? BUSY_PAUSE_MS : calls > 0 ? PAUSE_MS : 0);
    await waitForRateLimit();
    calls++;
    try {
      const { answers, model, usage } = await assignMusclesWithGemini(gemini, batch, GEMINI_MUSCLES_MODEL);
      const answerById = new Map(answers.exercises.map((answer) => [answer.id, answer]));
      checked = batch.map((input) => checkAssignment(input, answerById.get(input.id), groupSecondary.get(input.id)!));
      spent = { model, usage };
    } catch (error) {
      if (error instanceof AiProviderError) {
        if (attempt < BUSY_RETRIES) {
          console.log(`batch ${label}: AI ${error.kind}, retrying in 30 s`);
          continue;
        }
        failure = `AI ${error.kind} after ${BUSY_RETRIES} retries`;
      } else if (error instanceof MusclesFailedError) {
        failure = `answer ${error.reason}`;
        if (error.usage) spent = { model: GEMINI_MUSCLES_MODEL, usage: error.usage };
      } else {
        throw error;
      }
    }
  }

  if (checked === null) {
    checked = batch.map((input) => ({ ...checkAssignment(input, undefined, groupSecondary.get(input.id)!), reason: failure }));
  }
  for (const result of checked) progress.results[result.id] = result;
  const usageEntry = spent ? addUsage(label, spent.model, spent.usage) : null;
  saveProgress(progress);
  if (usageEntry && (await recordUsage(usageEntry))) {
    progress.pending_usage = progress.pending_usage.filter((entry) => entry !== usageEntry);
    saveProgress(progress);
  }
  const done = inputs.length - pending.length + start + batch.length;
  console.log(`batch ${label}: ${failure ?? "ok"} | ${done}/${inputs.length} | list-price cost so far $${progress.cost_usd.toFixed(6)}`);
}

const results = inputs.map((input) => progress.results[input.id]!);
writeFileSync(
  outputPath,
  `${JSON.stringify(
    results.map(({ id, main, secondary, fallback }) => ({ id, main, secondary, fallback })),
    null,
    2,
  )}\n`,
);

const exerciseById = new Map(exercises.map((ex) => [ex.id, ex]));
const flagged = results.filter((result) => result.review);
const sampled = sample(
  results.filter((result) => !result.review),
  SAMPLE_SIZE,
  SAMPLE_SEED,
).sort(byId);
const header = "id,name,equipment,target,main,secondary,confidence,review_reason";
const rows = [...flagged, ...sampled].map((result) => {
  const ex = exerciseById.get(result.id)!;
  return [result.id, ex.name.trim(), ex.equipment, ex.target, result.main ?? "", result.secondary.join("; "), result.confidence, result.reason ?? ""]
    .map(csvField)
    .join(",");
});
writeFileSync(reviewPath, `${[header, ...rows].join("\n")}\n`);

console.log(`\nwrote ${outputPath} (${results.length} exercises)`);
console.log(`wrote ${reviewPath} (${flagged.length} flagged + ${sampled.length} sampled, seed ${SAMPLE_SEED})`);
printSummary(results, progress);
