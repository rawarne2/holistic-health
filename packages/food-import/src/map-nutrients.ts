import { MICRONUTRIENTS, type Micronutrient, type MicronutrientKey } from "@hh/shared";
import { mapUsdaFood, type FoodRow, type UsdaFood } from "./map-usda";

/** What one USDA food adds to `food_nutrients`: only what its record lists, since unknown is not zero. */
export type NutrientRow = Pick<FoodRow, "source" | "source_ref"> & { per_100: Partial<Record<MicronutrientKey, number>> };

/** Vitamin A as older foods list it. IU per microgram depends on the kind of vitamin A, so only its zero is usable. */
const VITAMIN_A_IU = 1104;

/** Micrograms in each unit of weight, as the files write them. */
const MICROGRAMS: Partial<Record<string, number>> = { g: 1e6, mg: 1e3, "µg": 1, "μg": 1, ug: 1, mcg: 1 };

/**
 * Numbers in the 2018-04 SR Legacy file that are 100 or 1,000 times those of the same kind of food: a unit slip.
 * They become unknown, as what was meant is not in the file.
 */
const WRONG: Partial<Record<string, MicronutrientKey[]>> = {
  "168966": ["manganese_mg"], // Enfamil Newborn powder: 77 mg, where its other powders have 0.077
  "172294": ["copper_mg", "manganese_mg"], // PurAmino Toddler powder: 370 and 124 mg, where PurAmino has 0.37 and 0.124
  "173174": ["manganese_mg"], // SlimFast high protein mix: 269 mg
  "174181": ["manganese_mg"], // high protein shake mix: 125 mg
  "173487": ["vitamin_c_mg"], // Gerber apple, carrot and squash: 2,730 mg
};

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** The vitamins and minerals of one USDA record, or null for a record the food import does not use. */
export function mapUsdaNutrients(record: UsdaFood): NutrientRow | null {
  const mapped = mapUsdaFood(record);
  if (!mapped) return null;
  const { source, source_ref } = mapped.food;

  const byId = new Map((record.foodNutrients ?? []).map((entry) => [entry.nutrient?.id, entry]));
  const per_100: NutrientRow["per_100"] = {};
  for (const nutrient of MICRONUTRIENTS as readonly Micronutrient[]) {
    // `foods` already has these.
    if (nutrient.column || WRONG[source_ref]?.includes(nutrient.key)) continue;
    const entry = byId.get(nutrient.usdaId);
    const from = MICROGRAMS[entry?.nutrient?.unitName ?? ""];
    const amount = entry?.amount;
    if (from === undefined || typeof amount !== "number" || amount < 0) continue;
    per_100[nutrient.key] = round3((amount * from) / MICROGRAMS[nutrient.unit]!);
  }
  if (per_100.vitamin_a_mcg === undefined && byId.get(VITAMIN_A_IU)?.amount === 0) per_100.vitamin_a_mcg = 0;
  return { source, source_ref, per_100 };
}
