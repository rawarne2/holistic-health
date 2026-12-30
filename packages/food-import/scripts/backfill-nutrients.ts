import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { MICRONUTRIENTS, type Micronutrient } from "@hh/shared";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { mapUsdaNutrients, type NutrientRow } from "../src/map-nutrients";
import type { UsdaFood } from "../src/map-usda";
import { planBackfill } from "../src/plan-backfill";

// Fills `food_nutrients` (vitamins and minerals) for the shared USDA foods already in `foods`, matched by source and
// source_ref. It never writes to `foods`, and never touches a food with an owner. Safe to run again: only rows that
// are new or different are written. Run it again after import-usda.ts has added foods.
//
// Without --write it only prints what it would do. Without SUPABASE_URL it reads the files alone.
// Run from the repo root, after the food_nutrients migration:
//   npx tsx --env-file=supabase/.env.local packages/food-import/scripts/backfill-nutrients.ts [--data <folder>] [--write]
const here = dirname(fileURLToPath(import.meta.url));
const { values: options } = parseArgs({ options: { write: { type: "boolean", default: false }, data: { type: "string" } } });
const dataDir = options.data ? resolve(options.data) : join(here, "..", "data");
const FILES = [
  "FoodData_Central_foundation_food_json_2026-10-29.json",
  "surveyDownload.json",
  "FoodData_Central_sr_legacy_food_json_2018-04.json",
];
const SOURCES = ["usda_foundation", "usda_survey", "usda_sr_legacy"];
const PAGE = 1000;
const BATCH = 500;
/** What the API answers when the table is not there. */
const NO_TABLE = "PGRST205";

const url = process.env.SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (options.write && (!url || !secretKey)) {
  console.error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in supabase/.env.local first.");
  process.exit(1);
}

const rows: NutrientRow[] = [];
for (const file of FILES) {
  const parsed = JSON.parse(readFileSync(join(dataDir, file), "utf8")) as Record<string, UsdaFood[]>;
  const records = Object.values(parsed)[0];
  const mapped = records.map(mapUsdaNutrients).filter((entry) => entry !== null);
  console.log(`${file}: ${records.length} records, ${mapped.length} usable`);
  rows.push(...mapped);
}

console.log(`\nFoods that list each nutrient, of ${rows.length}:`);
for (const { key, column } of MICRONUTRIENTS as readonly Micronutrient[]) {
  if (column) continue; // already in foods
  console.log(`  ${key.padEnd(20)} ${rows.filter(({ per_100 }) => per_100[key] !== undefined).length}`);
}
console.log("\nSamples:");
for (const source of SOURCES) console.log(" ", JSON.stringify(rows.find((entry) => entry.source === source)));
const bytes = rows.reduce((sum, { per_100 }) => sum + JSON.stringify(per_100).length, 0);
console.log(`\n${(bytes / 1e6).toFixed(1)} MB as JSON`);

if (url && secretKey) {
  await backfill(createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } }));
} else {
  console.log("\nNo SUPABASE_URL and SUPABASE_SECRET_KEY, so nothing was compared with the database.");
}

async function backfill(supabase: SupabaseClient) {
  const foods: { id: string; source: string; source_ref: string }[] = [];
  for (let last = PAGE; last === PAGE; ) {
    const { data, error } = await supabase
      .from("foods")
      .select("id, source, source_ref")
      .is("owner_id", null)
      .in("source", SOURCES)
      .order("id")
      .range(foods.length, foods.length + PAGE - 1);
    if (error) throw new Error(error.message);
    foods.push(...data);
    last = data.length;
  }

  const existing = new Map<string, Record<string, number>>();
  for (let last = PAGE; last === PAGE; ) {
    const { data, error } = await supabase
      .from("food_nutrients")
      .select("food_id, per_100")
      .order("food_id")
      .range(existing.size, existing.size + PAGE - 1);
    if (error?.code === NO_TABLE && !options.write) {
      console.log("\nThe food_nutrients table is not there yet: apply its migration before --write.");
      break;
    }
    if (error) throw new Error(error.message);
    for (const { food_id, per_100 } of data) existing.set(food_id, per_100);
    last = data.length;
  }

  const { writes, unchanged, notInDatabase, notInFiles } = planBackfill(rows, foods, existing);
  console.log(
    `\n${foods.length} shared USDA foods in the database: ${writes.length} to write, ${unchanged} already the same, ` +
      `${notInFiles} not in these files. ${notInDatabase} foods in the files are not in the database.`,
  );
  if (!options.write) {
    console.log("Nothing was written. Add --write to write them.");
    return;
  }
  for (let start = 0; start < writes.length; start += BATCH) {
    const { error } = await supabase.from("food_nutrients").upsert(writes.slice(start, start + BATCH), { onConflict: "food_id" });
    if (error) throw new Error(`After ${start} of ${writes.length}: ${error.message}. Run it again to go on.`);
    console.log(`${Math.min(start + BATCH, writes.length)} of ${writes.length} written`);
  }
}
