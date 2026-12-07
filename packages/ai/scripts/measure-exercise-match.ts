import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { EXERCISE_MATCH_RULE, MATCH_EXERCISES_MAX_ITEMS, type CaptureDraft } from "@hh/shared";

import {
  bestExerciseRule,
  rightRate,
  scoreExerciseSet,
  sweepExerciseRules,
  wrongRate,
  type ExerciseLine,
  type ExerciseOutcome,
} from "../src/exercise-score";
import { parseCaptureWithGemini } from "../src/providers/gemini";

// The slice 6 exercise-match measurement. Run from the repo root:
//   1. npx tsx --env-file=apps/web/.env.local packages/ai/scripts/measure-exercise-match.ts drafts
//      Captures each test line on gemini-3.5-flash-lite in workout mode (one call every 7 s on the
//      free tier), saves out/drafts.json, and writes out/match.sql.
//      (`sql` rewrites out/match.sql from the saved drafts, with no AI calls.)
//   2. Run out/match.sql with Supabase execute_sql (as the owner) and save the single JSON value it
//      returns as out/match.json.
//   3. npx tsx packages/ai/scripts/measure-exercise-match.ts score
//      Joins the drafts and the match rows, prints the rule sweep, the current rule's numbers, and
//      a per-line breakdown.
const GEMINI_CAPTURE_MODEL = "gemini-3.5-flash-lite";
const PER_ITEM = 10;
const PAUSE_MS = 7_000;

const here = dirname(fileURLToPath(import.meta.url));
const setDir = join(here, "exercise-set");
const outDir = join(setDir, "out");
const lines: ExerciseLine[] = JSON.parse(readFileSync(join(setDir, "lines.json"), "utf8"));

const [command] = process.argv.slice(2);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)];
};
const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;
const readJson = (file: string) => JSON.parse(readFileSync(join(outDir, file), "utf8"));
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const gemini = () => new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: 60_000 } });

/** One captured line: its draft (or the error that stopped the capture). */
type DraftRecord = { id: string; seconds: number; draft?: CaptureDraft; error?: string };
/** One line's match rows: candidates per returned exercise, as [source_ref, score], best first. */
type MatchRecord = { line: string; i: number; c: [string, number][] };

const workoutExercises = (record: DraftRecord) =>
  record.draft?.kind === "workout" ? (record.draft.workout?.exercises ?? []) : [];

const sqlText = (text: string) => `'${text.replace(/'/g, "''")}'`;

/**
 * The measurement query: `match_exercises` for every line's exercises, as one JSON array of
 * {line, i: exercise index, c: [[source_ref, score], ...]}. Joins `exercises` so candidates carry
 * the source_ref the test lines accept, not the internal uuid.
 */
function matchSql(records: { id: string; items: { search_terms: string[]; equipment: string | null }[] }[]): string {
  const values = records.map((record) => `(${sqlText(record.id)}, ${sqlText(JSON.stringify(record.items))}::jsonb)`);
  return `select coalesce(json_agg(json_build_object('line', m.id, 'i', r.item_index, 'c', r.c) order by m.id, r.item_index), '[]'::json) as result
  from (values ${values.join(",\n    ")}) as m(id, items)
 cross join lateral (
   select x.item_index,
          json_agg(json_build_array(e.source_ref, x.score) order by x.rank) as c
     from public.match_exercises(m.items, ${PER_ITEM}) x
     join public.exercises e on e.id = x.id
    group by x.item_index
 ) r;\n`;
}

function writeSql(records: DraftRecord[]) {
  const sql = matchSql(
    records
      .filter((record) => !record.error)
      .map((record) => ({
        id: record.id,
        items: workoutExercises(record)
          .slice(0, MATCH_EXERCISES_MAX_ITEMS)
          .map((ex) => ({ search_terms: ex.search_terms, equipment: ex.equipment })),
      }))
      .filter((record) => record.items.length > 0),
  );
  writeFileSync(join(outDir, "match.sql"), sql);
}

async function drafts() {
  mkdirSync(outDir, { recursive: true });
  const client = gemini();
  const records: DraftRecord[] = [];
  for (const line of lines) {
    const started = Date.now();
    try {
      const result = await parseCaptureWithGemini(client, { text: line.text, mode: "workout" }, GEMINI_CAPTURE_MODEL);
      records.push({ id: line.id, seconds: (Date.now() - started) / 1000, draft: result.draft });
    } catch (error) {
      records.push({ id: line.id, seconds: (Date.now() - started) / 1000, error: errorText(error) });
    }
    console.log(line.id, records.at(-1)?.seconds, records.at(-1)?.error ? "FAILED" : "ok");
    await sleep(PAUSE_MS);
  }
  writeFileSync(join(outDir, "drafts.json"), JSON.stringify(records, null, 2));
  writeSql(records);
  const seconds = records.map((record) => record.seconds);
  const failed = records.filter((record) => record.error).length;
  console.log(`median ${median(seconds)} s, slowest ${Math.max(...seconds)} s, failed ${failed} of ${records.length}`);
  console.log("next: run out/match.sql with execute_sql, save the JSON as out/match.json, then `score`");
}

function sql() {
  writeSql(readJson("drafts.json"));
  console.log("wrote match.sql");
}

/** Joins the saved drafts with the match rows into one outcome per line, candidates best first. */
function outcomesFrom(records: DraftRecord[], rows: MatchRecord[]): ExerciseOutcome[] {
  const byKey = new Map(rows.map((row) => [`${row.line}:${row.i}`, row.c]));
  return records
    .filter((record) => !record.error)
    .map((record) => ({
      lineId: record.id,
      exercises: workoutExercises(record).map((_ex, index) => ({
        candidates: (byKey.get(`${record.id}:${index}`) ?? []).map(([source_ref, score]) => ({ source_ref, score })),
      })),
    }));
}

function reportRule(label: string, rule: { minScore: number; minLead: number }, outcomes: ExerciseOutcome[]) {
  const score = scoreExerciseSet(lines, outcomes, rule);
  console.log(
    `${label} ${JSON.stringify(rule)}: right ${pct(rightRate(score))} (${score.right}/${score.expected}), ` +
      `wrong ${pct(wrongRate(score))} (${score.wrong}/${score.returned}), choices ${score.choices}, ` +
      `right-among-choices ${score.rightAmongChoices}`,
  );
}

function score() {
  const records: DraftRecord[] = readJson("drafts.json");
  const rows: MatchRecord[] = readJson("match.json") ?? [];
  const outcomes = outcomesFrom(records, rows);

  const failures = records.filter((record) => record.error);
  console.log(`== ${outcomes.length} of ${lines.length} lines captured`);
  for (const failure of failures) console.log(`  failed ${failure.id}: ${failure.error}`);

  reportRule("current rule", EXERCISE_MATCH_RULE, outcomes);
  const best = bestExerciseRule(sweepExerciseRules(lines, outcomes));
  if (best) reportRule("best rule", best.rule, outcomes);
  else console.log("best rule: none keeps wrong matches at 5% or less");

  console.log("\n-- per line --");
  const byId = new Map(records.map((record) => [record.id, record]));
  const rowsByKey = new Map(rows.map((row) => [`${row.line}:${row.i}`, row.c]));
  for (const line of lines) {
    const record = byId.get(line.id);
    if (record?.error) {
      console.log(`\n#${line.id} "${line.text}" -> FAILED: ${record.error}`);
      continue;
    }
    console.log(`\n#${line.id} "${line.text}"`);
    workoutExercises(record ?? { id: line.id, seconds: 0 }).forEach((ex, index) => {
      const candidates = rowsByKey.get(`${line.id}:${index}`) ?? [];
      const top = candidates[0];
      const want = line.exercises[index]?.acceptable ?? [];
      console.log(
        `  "${ex.name}" [${(ex.search_terms ?? []).join(", ")}]${ex.equipment ? ` {${ex.equipment}}` : ""} ` +
          `-> ${top ? `${top[0]} (${top[1]})` : "no candidates"}  accept=[${want.join(",")}]`,
      );
    });
  }
}

if (command === "drafts") await drafts();
else if (command === "sql") sql();
else if (command === "score") score();
else console.log("usage: measure-exercise-match.ts drafts|sql|score");
