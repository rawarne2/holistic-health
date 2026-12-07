import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import type { MuscleId } from "@hh/shared";
import {
  exerciseRow,
  groupLevelMuscles,
  type AssignedMuscles,
  type DatasetExercise,
  type ExerciseRow,
} from "../src/map-exercises";

// Seeds the shared exercise library (owner_id null) from the exercise dataset and the AI muscle pass.
// Safe to run again: exercises already seeded are skipped, never deleted or rewritten. A later pass
// will correct muscle labels in its own update script.
// Run from the repo root:
//   npx tsx --env-file=supabase/.env.local packages/food-import/scripts/import-exercises.ts
const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, "..", "data");
const BATCH = 200;

// One entry of the AI muscle pass (packages/ai/scripts/assign-muscles.ts). A `fallback: true` entry
// means the AI did not assign muscles, so the exercise keeps its group-level muscles.
type MuscleEntry = { id: string; main: MuscleId | null; secondary: MuscleId[]; fallback: boolean };

// A few basic exercises the dataset is missing. They are shared-library rows, so the schema requires
// source "exercisedb"; the synthetic "hh-" refs keep them clear of the dataset's numeric ids and out of
// its upserts. Grouping variations/progressions together is a later feature (see the roadmap).
const CURATED: ExerciseRow[] = [
  {
    source: "exercisedb",
    source_ref: "hh-plank",
    owner_id: null,
    name: "plank",
    kind: "hold",
    body_part: "waist",
    equipment: "body weight",
    main_muscle: "abs",
    secondary_muscles: ["lower_back"],
    muscles_from_ai: false,
    instruction_steps: [
      "Rest on your forearms and toes with your body in a straight line from head to heels.",
      "Brace your abs and glutes and hold, keeping your hips level and your back flat.",
    ],
  },
  {
    source: "exercisedb",
    source_ref: "hh-side-plank",
    owner_id: null,
    name: "side plank",
    kind: "hold",
    body_part: "waist",
    equipment: "body weight",
    main_muscle: "obliques",
    secondary_muscles: ["abs"],
    muscles_from_ai: false,
    instruction_steps: [
      "Lie on one side resting on that forearm, feet stacked.",
      "Lift your hips so your body is a straight line, hold, then switch sides.",
    ],
  },
];

const url = process.env.SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (!url || !secretKey) {
  console.error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in supabase/.env.local first.");
  process.exit(1);
}
const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function existingRefs(): Promise<Set<string>> {
  const refs = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("exercises")
      .select("source_ref")
      .is("owner_id", null)
      .eq("source", "exercisedb")
      .order("source_ref")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of data) if (row.source_ref) refs.add(row.source_ref);
    if (data.length < 1000) return refs;
  }
}

const exercises = JSON.parse(readFileSync(join(dataDir, "raw", "exercises.json"), "utf8")) as DatasetExercise[];
const muscleList = JSON.parse(readFileSync(join(dataDir, "exercise-muscles.json"), "utf8")) as MuscleEntry[];
const muscleById = new Map(muscleList.map((entry) => [entry.id, entry]));

// Build every row first, so an unmapped target (UnknownTargetError) stops the script before any write.
const rows: ExerciseRow[] = [];
const byKind: Record<string, number> = {};
const unknownSecondary = new Set<string>();
let aiAssigned = 0;
let groupOnly = 0;
let noMuscleEntry = 0;

for (const ex of exercises) {
  const entry = muscleById.get(ex.id);
  // The AI pass refined this exercise only when there is a non-fallback entry for it.
  const assigned: AssignedMuscles | null =
    entry && !entry.fallback ? { id: entry.id, main: entry.main, secondary: entry.secondary } : null;
  // groupLevelMuscles runs for every exercise: it reports unknown secondary names and throws
  // UnknownTargetError on an unmapped target, whichever muscle source the row ends up using.
  for (const name of groupLevelMuscles(ex).unknownSecondary) unknownSecondary.add(name);
  const row = exerciseRow(ex, assigned);
  rows.push(row);
  if (!entry) noMuscleEntry += 1;
  if (assigned) aiAssigned += 1;
  else groupOnly += 1;
  byKind[row.kind] = (byKind[row.kind] ?? 0) + 1;
}

for (const row of CURATED) {
  rows.push(row);
  byKind[row.kind] = (byKind[row.kind] ?? 0) + 1;
}

const already = await existingRefs();
const fresh = rows.filter((row) => !already.has(row.source_ref));

let inserted = 0;
for (let start = 0; start < fresh.length; start += BATCH) {
  const batch = fresh.slice(start, start + BATCH);
  // A plain upsert cannot be used: the unique index on (source, source_ref) is partial
  // (where source_ref is not null), which ON CONFLICT cannot infer. Insert only the missing rows.
  const { error } = await supabase.from("exercises").insert(batch);
  if (error) throw new Error(`insert at ${start}: ${error.message}`);
  inserted += batch.length;
}

console.log(`exercise dataset: ${exercises.length} records`);
console.log(`by kind: ${Object.entries(byKind).map(([k, n]) => `${k} ${n}`).join(", ")}`);
console.log(`muscles: ${aiAssigned} AI-assigned, ${groupOnly} group-level (${noMuscleEntry} with no muscle entry), plus ${CURATED.length} curated`);
console.log(
  unknownSecondary.size
    ? `unknown secondary names (${unknownSecondary.size}): ${[...unknownSecondary].sort().join(", ")}`
    : "unknown secondary names: none",
);
console.log(`${already.size} already seeded, ${inserted} inserted`);
