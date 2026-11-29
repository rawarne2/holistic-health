import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { MATCH_RULE, type CaptureDraft } from "@hh/shared";
import {
  bestRule,
  capturedMeals,
  commonMeals,
  failures,
  outcomesFrom,
  scoreMatchSet,
  sweepRules,
  type CompactCandidate,
  type MealOutcome,
  type PicksRecord,
  type TestMeal,
} from "../src/match-score";
import { estimateCostUsd, type TokenUsage } from "../src/pricing";
import { parseCaptureWithGemini } from "../src/providers/gemini";
import { GEMINI_RERANK_MODEL, rerankWithGemini } from "../src/providers/gemini-rerank";
import { hasCandidates, RERANK_MAX_CANDIDATES, type RerankItem } from "../src/rerank";

// The slice 5 match-rate measurement. Run from the repo root:
//   1. npx tsx --env-file=apps/web/.env.local packages/ai/scripts/measure-match.ts drafts [model ...]
//      Captures each test meal on each model (one call every 7 s for the free tier), saves
//      out/drafts-<model>.json, and writes out/match-<model>.sql.
//      (`sql [model ...]` rewrites out/match-<model>.sql from saved drafts, with no AI calls.)
//   2. Run each out/match-<model>.sql with Supabase execute_sql, and save the single JSON value
//      it returns as out/match-<model>.json.
//   3. npx tsx --env-file=apps/web/.env.local packages/ai/scripts/measure-match.ts rerank [model ...]
//      Re-ranks each captured meal's candidates (one call per meal, every 7 s) and saves
//      out/picks-<model>.json. GEMINI_RERANK_MODEL picks the re-rank model.
//   4. npx tsx packages/ai/scripts/measure-match.ts score [model ...]
//      Scores picks where out/picks-<model>.json exists, else the match rule. Each model is scored
//      on the meals it has a result for, then all models on the meals none of them failed.
const here = dirname(fileURLToPath(import.meta.url));
const setDir = join(here, "match-set");
const outDir = join(setDir, "out");
const DEFAULT_MODELS = ["gemini-3.6-flash", "gemini-3.5-flash-lite"];
const PAUSE_MS = 7_000;

const [command, ...rest] = process.argv.slice(2);
const models = rest.length > 0 ? rest : DEFAULT_MODELS;
const meals: TestMeal[] = JSON.parse(readFileSync(join(setDir, "meals.json"), "utf8"));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const sqlText = (text: string) => `'${text.replace(/'/g, "''")}'`;
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)];
};
const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;
const readJson = (file: string) => JSON.parse(readFileSync(join(outDir, file), "utf8"));
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const gemini = () => new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: 60_000 } });

type DraftRecord = { id: number; seconds: number; draft?: CaptureDraft; error?: string };
type MatchRecord = { m: number; i: number; c: CompactCandidate[] };

const mealItems = (record: DraftRecord) => (record.draft?.kind === "meal" ? (record.draft.meal?.items ?? []) : []);

function writeSql(model: string, records: DraftRecord[]) {
  const values = records.map(
    (record) => `(${record.id}, ${sqlText(JSON.stringify(mealItems(record).map((item) => ({ search_terms: item.search_terms }))))}::jsonb)`,
  );
  const sql = `select json_agg(json_build_object('m', m.id, 'i', r.item_index, 'c', r.c) order by m.id, r.item_index) as result
  from (values ${values.join(",\n    ")}) as m(id, items)
 cross join lateral (
   select x.item_index,
          json_agg(json_build_array(x.id, x.score, x.kcal_per_100, left(x.name || coalesce(', ' || x.detail, ''), 100)) order by x.rank) as c
     from public.match_foods(m.items, ${RERANK_MAX_CANDIDATES}) x
    group by x.item_index
 ) r;\n`;
  writeFileSync(join(outDir, `match-${model}.sql`), sql);
}

async function drafts() {
  mkdirSync(outDir, { recursive: true });
  const client = gemini();
  for (const model of models) {
    const records: DraftRecord[] = [];
    for (const meal of meals) {
      const started = Date.now();
      try {
        const result = await parseCaptureWithGemini(client, { text: meal.text }, model);
        records.push({ id: meal.id, seconds: (Date.now() - started) / 1000, draft: result.draft });
      } catch (error) {
        records.push({ id: meal.id, seconds: (Date.now() - started) / 1000, error: errorText(error) });
      }
      console.log(model, meal.id, records.at(-1)?.seconds, records.at(-1)?.error ? "FAILED" : "ok");
      await sleep(PAUSE_MS);
    }
    writeFileSync(join(outDir, `drafts-${model}.json`), JSON.stringify(records, null, 2));
    writeSql(model, records);
    const seconds = records.map((record) => record.seconds);
    const failed = records.filter((record) => record.error).length;
    console.log(`${model}: median ${median(seconds)} s, slowest ${Math.max(...seconds)} s, failed ${failed} of ${records.length}`);
  }
}

function sql() {
  for (const model of models) {
    writeSql(model, readJson(`drafts-${model}.json`));
    console.log(`wrote match-${model}.sql`);
  }
}

/** The re-rank's input for one meal: each draft item with its candidates from the measurement query. */
function rerankItems(record: DraftRecord, rows: MatchRecord[]): RerankItem[] {
  return mealItems(record).map((item, index) => ({
    name: item.name,
    detail: item.detail,
    brand: item.brand,
    quantity: item.quantity,
    unit: item.unit,
    grams: item.grams,
    candidates: (rows.find((row) => row.m === record.id && row.i === index)?.c ?? []).map(([id, , kcal, name]) => ({
      id,
      name,
      detail: null,
      brand: null,
      kcal_per_100: kcal,
    })),
  }));
}

async function rerank() {
  const client = gemini();
  const rerankModel = process.env.GEMINI_RERANK_MODEL || GEMINI_RERANK_MODEL;
  for (const model of models) {
    const drafted: DraftRecord[] = readJson(`drafts-${model}.json`);
    const rows: MatchRecord[] = readJson(`match-${model}.json`) ?? [];
    const records: (PicksRecord & { seconds: number; usage?: TokenUsage })[] = [];
    for (const record of drafted.filter((r) => !r.error)) {
      const items = rerankItems(record, rows);
      if (!hasCandidates(items)) {
        records.push({ id: record.id, seconds: 0, picks: items.map(() => null) });
        continue;
      }
      const started = Date.now();
      try {
        const result = await rerankWithGemini(client, items, rerankModel);
        records.push({ id: record.id, seconds: (Date.now() - started) / 1000, picks: result.picks, usage: result.usage });
      } catch (error) {
        records.push({ id: record.id, seconds: (Date.now() - started) / 1000, error: errorText(error) });
      }
      console.log(model, rerankModel, record.id, records.at(-1)?.seconds, records.at(-1)?.error ?? "ok");
      await sleep(PAUSE_MS);
    }
    writeFileSync(join(outDir, `picks-${model}.json`), JSON.stringify(records, null, 2));
    const called = records.filter((record) => record.seconds > 0);
    const seconds = called.map((record) => record.seconds);
    const cost = called.reduce((sum, record) => sum + (record.usage ? (estimateCostUsd(rerankModel, record.usage) ?? 0) : 0), 0);
    console.log(
      `${model} re-ranked by ${rerankModel}: ${called.length} calls, median ${median(seconds)} s, slowest ${Math.max(0, ...seconds)} s, ` +
        `failed ${records.filter((record) => record.error).length}, list-price cost $${cost.toFixed(5)}`,
    );
  }
}

function report(label: string, set: TestMeal[], outcomes: MealOutcome[], picked: boolean) {
  if (picked) {
    const score = scoreMatchSet(set, outcomes, MATCH_RULE);
    console.log(`${label}: right ${pct(score.rightRate)} (${score.right}/${score.expected}), wrong ${pct(score.wrongRate)} (${score.wrong}/${score.aiItems})`);
    return;
  }
  const current = scoreMatchSet(set, outcomes, MATCH_RULE);
  console.log(`${label}, MATCH_RULE ${JSON.stringify(MATCH_RULE)}: right ${pct(current.rightRate)}, wrong ${pct(current.wrongRate)}`);
  const best = bestRule(sweepRules(set, outcomes));
  console.log(
    best
      ? `${label}, best rule ${JSON.stringify(best.rule)}: right ${pct(best.score.rightRate)}, wrong ${pct(best.score.wrongRate)}`
      : `${label}: no rule keeps wrong matches at 5% or less`,
  );
}

function score() {
  const byModel = models.map((model) => {
    const records = readJson(`drafts-${model}.json`);
    const rows = readJson(`match-${model}.json`) ?? [];
    const picksFile = `picks-${model}.json`;
    const picks: PicksRecord[] | undefined = existsSync(join(outDir, picksFile)) ? readJson(picksFile) : undefined;
    return { model, picked: picks !== undefined, outcomes: outcomesFrom(records, rows, picks) };
  });

  for (const { model, picked, outcomes } of byModel) {
    const set = capturedMeals(meals, outcomes);
    console.log(`\n== ${model} (${picked ? "re-rank picks" : "match rule"}), ${set.length} of ${meals.length} meals`);
    report("own meals", set, outcomes, picked);
    for (const failure of failures(outcomes)) console.log(`  failed #${failure.mealId}: ${failure.reason}`);
    for (const outcome of outcomes.filter((o) => !o.failed)) {
      const meal = meals.find((m) => m.id === outcome.mealId)!;
      console.log(`\n#${meal.id} ${meal.text}`);
      for (const item of outcome.items) {
        const top = item.candidates[0];
        const chosen = item.pick !== undefined ? item.candidates.find(([id]) => id === item.pick) : undefined;
        const pickText = item.pick === undefined ? "" : item.pick === null ? " | pick: estimate" : ` | pick: ${chosen?.[3] ?? item.pick}`;
        console.log(`  ${item.name} -> ${top ? `${top[3]} (${top[1]})` : "no candidates"}${pickText}`);
      }
    }
  }

  if (byModel.length > 1) {
    const common = commonMeals(meals, byModel.map((entry) => entry.outcomes));
    console.log(`\n== All models on the ${common.length} meals none of them failed`);
    for (const { model, picked, outcomes } of byModel) report(model, common, outcomes, picked);
  }
}

if (command === "drafts") await drafts();
else if (command === "sql") sql();
else if (command === "rerank") await rerank();
else if (command === "score") score();
else console.log("usage: measure-match.ts drafts|sql|rerank|score [model ...]");
