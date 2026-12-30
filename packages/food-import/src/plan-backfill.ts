import type { NutrientRow } from "./map-nutrients";

type Per100 = Partial<Record<string, number>>;
export type NutrientWrite = { food_id: string; per_100: Per100 };

const sameNumbers = (a: Per100, b: Per100) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
};

/**
 * Which rows of `food_nutrients` to write. `foods` are the shared USDA foods in the database, and `existing` what is
 * already there by food id, so a second run writes only what changed.
 */
export function planBackfill(
  rows: readonly NutrientRow[],
  foods: readonly { id: string; source: string; source_ref: string }[],
  existing: ReadonlyMap<string, Per100>,
) {
  const idByRef = new Map(foods.map((food) => [`${food.source}:${food.source_ref}`, food.id]));
  const writes: NutrientWrite[] = [];
  let unchanged = 0;
  let matched = 0;
  for (const { source, source_ref, per_100 } of rows) {
    const food_id = idByRef.get(`${source}:${source_ref}`);
    if (!food_id) continue;
    matched += 1;
    const before = existing.get(food_id);
    if (before && sameNumbers(before, per_100)) unchanged += 1;
    else if (Object.keys(per_100).length > 0) writes.push({ food_id, per_100 });
  }
  return { writes, unchanged, notInDatabase: rows.length - matched, notInFiles: foods.length - matched };
}
