import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { bestRule, outcomesFrom, sweepRules, type TestMeal } from "../src/match-score";
import { parseCaptureWithGemini } from "../src/providers/gemini";

// The slice 5 match-rate measurement. Run from the repo root:
//   1. npx tsx --env-file=apps/web/.env.local packages/ai/scripts/measure-match.ts drafts [model ...]
//      Captures each test meal on each model (one call every 7 s for the free tier), saves
//      out/drafts-<model>.json, and writes out/match-<model>.sql.
//   2. Run each out/match-<model>.sql with Supabase execute_sql, and save the single JSON value
//      it returns as out/match-<model>.json.
//   3. npx tsx packages/ai/scripts/measure-match.ts score [model ...]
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

async function drafts() {
  mkdirSync(outDir, { recursive: true });
  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: 60_000 } });
  for (const model of models) {
    const records = [];
    for (const meal of meals) {
      const started = Date.now();
      try {
        const result = await parseCaptureWithGemini(client, { text: meal.text }, model);
        records.push({ id: meal.id, seconds: (Date.now() - started) / 1000, draft: result.draft });
      } catch (error) {
        records.push({ id: meal.id, seconds: (Date.now() - started) / 1000, error: error instanceof Error ? error.message : String(error) });
      }
      console.log(model, meal.id, records.at(-1)?.seconds, "error" in records.at(-1)! ? "FAILED" : "ok");
      await sleep(PAUSE_MS);
    }
    writeFileSync(join(outDir, `drafts-${model}.json`), JSON.stringify(records, null, 2));

    const values = records.map((record) => {
      const items = "draft" in record && record.draft?.kind === "meal" ? (record.draft.meal?.items ?? []) : [];
      return `(${record.id}, ${sqlText(JSON.stringify(items.map((item) => ({ search_terms: item.search_terms }))))}::jsonb)`;
    });
    const sql = `select json_agg(json_build_object('m', m.id, 'i', r.item_index, 'c', r.c) order by m.id, r.item_index) as result
  from (values ${values.join(",\n    ")}) as m(id, items)
 cross join lateral (
   select x.item_index,
          json_agg(json_build_array(x.id, x.score, x.kcal_per_100, left(x.name || coalesce(', ' || x.detail, ''), 60)) order by x.rank) as c
     from public.match_foods(m.items, 2) x
    group by x.item_index
 ) r;\n`;
    writeFileSync(join(outDir, `match-${model}.sql`), sql);
    const seconds = records.map((record) => record.seconds);
    const failed = records.filter((record) => "error" in record).length;
    console.log(`${model}: median ${median(seconds)} s, slowest ${Math.max(...seconds)} s, failed ${failed} of ${records.length}`);
  }
}

function score() {
  for (const model of models) {
    const records = JSON.parse(readFileSync(join(outDir, `drafts-${model}.json`), "utf8"));
    const rows = JSON.parse(readFileSync(join(outDir, `match-${model}.json`), "utf8")) ?? [];
    const outcomes = outcomesFrom(records, rows);
    const results = sweepRules(meals, outcomes);
    const best = bestRule(results);
    const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;
    console.log(`\n== ${model}`);
    console.log("minScore minLead  right  wrong");
    for (const result of results.filter((r) => r.rule.minLead === (best?.rule.minLead ?? 0.05))) {
      console.log(`${result.rule.minScore.toFixed(2)}     ${result.rule.minLead.toFixed(2)}    ${pct(result.score.rightRate)}  ${pct(result.score.wrongRate)}`);
    }
    if (!best) {
      console.log("No rule keeps wrong matches at 5% or less.");
      continue;
    }
    console.log(`best: ${JSON.stringify(best.rule)} right ${pct(best.score.rightRate)} (${best.score.right}/${best.score.expected}) wrong ${pct(best.score.wrongRate)} (${best.score.wrong}/${best.score.aiItems})`);
    for (const outcome of outcomes) {
      const meal = meals.find((m) => m.id === outcome.mealId)!;
      console.log(`\n#${meal.id} ${meal.text}`);
      for (const item of outcome.items) {
        const top = item.candidates[0];
        console.log(`  ${item.name} -> ${top ? `${top[3]} (${top[1]})` : "no candidates"}`);
      }
    }
  }
}

if (command === "drafts") await drafts();
else if (command === "score") score();
else console.log("usage: measure-match.ts drafts|score [model ...]");
