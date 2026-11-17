import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { mapUsdaFood, type FoodRow, type PortionRow, type UsdaFood } from "../src/map-usda";

// Imports USDA FoodData Central's generic foods into the shared `foods` table.
// Safe to run again: foods already imported are skipped, never deleted or rewritten.
// Run from the repo root:
//   npx tsx --env-file=supabase/.env.local packages/food-import/scripts/import-usda.ts
const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, "..", "data");
const FILES = [
  "FoodData_Central_foundation_food_json_2026-10-29.json",
  "surveyDownload.json",
  "FoodData_Central_sr_legacy_food_json_2018-04.json",
];
const BATCH = 500;

const url = process.env.SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (!url || !secretKey) {
  console.error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in supabase/.env.local first.");
  process.exit(1);
}
const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function existingRefs(source: FoodRow["source"]): Promise<Set<string>> {
  const refs = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("foods")
      .select("source_ref")
      .is("owner_id", null)
      .eq("source", source)
      .order("source_ref")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of data) refs.add(row.source_ref);
    if (data.length < 1000) return refs;
  }
}

for (const file of FILES) {
  const parsed = JSON.parse(readFileSync(join(dataDir, file), "utf8")) as Record<string, UsdaFood[]>;
  const records = Object.values(parsed)[0];
  const mapped = records.map(mapUsdaFood).filter((entry) => entry !== null);
  const skipped = records.length - mapped.length;
  if (mapped.length === 0) {
    console.log(`${file}: nothing usable`);
    continue;
  }

  const already = await existingRefs(mapped[0].food.source);
  const fresh = mapped.filter((entry) => !already.has(entry.food.source_ref));
  let foods = 0;
  let portions = 0;

  for (let start = 0; start < fresh.length; start += BATCH) {
    const batch = fresh.slice(start, start + BATCH);
    const { data, error } = await supabase
      .from("foods")
      .insert(batch.map((entry) => entry.food))
      .select("id, source_ref");
    if (error) throw new Error(`${file}: ${error.message}`);

    const idByRef = new Map(data.map((row) => [row.source_ref, row.id]));
    const portionRows: (PortionRow & { food_id: string })[] = batch.flatMap((entry) =>
      entry.portions.map((portion) => ({ ...portion, food_id: idByRef.get(entry.food.source_ref)! })),
    );
    for (let p = 0; p < portionRows.length; p += 1000) {
      const { error: portionError } = await supabase.from("food_portions").insert(portionRows.slice(p, p + 1000));
      if (portionError) throw new Error(`${file} portions: ${portionError.message}`);
    }
    foods += batch.length;
    portions += portionRows.length;
  }

  console.log(
    `${file}: ${records.length} records, ${skipped} unusable, ${already.size} already imported, ${foods} foods and ${portions} portions added`,
  );
}
