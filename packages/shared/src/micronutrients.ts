import { per100Factor, type ExtraPer100 } from "./food";

/**
 * The vitamins and minerals the app adds up, with USDA FoodData Central's nutrient ids and the FDA's Daily Values for
 * adults and children from 4 years (21 CFR 101.9(c)(8)(iv) and (c)(9); checked against fda.gov on 2026-12-30).
 * The unit ends the key, since the key is all that is stored next to a number.
 *
 * - Vitamin A is in RAE and folate in DFE, as the Daily Values are. USDA lists both that way.
 * - Niacin's Daily Value is in niacin equivalents, which also count tryptophan. USDA's niacin does not.
 * - Vitamin K is phylloquinone (K1), the form USDA lists for most foods.
 * - Added sugars are left out: these USDA files do not have them.
 */
export const MICRONUTRIENTS = [
  { key: "vitamin_a_mcg", label: "Vitamin A", unit: "mcg", dailyValue: 900, group: "vitamins", usdaId: 1106 },
  { key: "vitamin_c_mg", label: "Vitamin C", unit: "mg", dailyValue: 90, group: "vitamins", usdaId: 1162 },
  { key: "vitamin_d_mcg", label: "Vitamin D", unit: "mcg", dailyValue: 20, group: "vitamins", usdaId: 1114 },
  { key: "vitamin_e_mg", label: "Vitamin E", unit: "mg", dailyValue: 15, group: "vitamins", usdaId: 1109 },
  { key: "vitamin_k_mcg", label: "Vitamin K", unit: "mcg", dailyValue: 120, group: "vitamins", usdaId: 1185 },
  { key: "thiamin_mg", label: "Thiamin (B1)", unit: "mg", dailyValue: 1.2, group: "vitamins", usdaId: 1165 },
  { key: "riboflavin_mg", label: "Riboflavin (B2)", unit: "mg", dailyValue: 1.3, group: "vitamins", usdaId: 1166 },
  { key: "niacin_mg", label: "Niacin (B3)", unit: "mg", dailyValue: 16, group: "vitamins", usdaId: 1167 },
  { key: "pantothenic_acid_mg", label: "Pantothenic acid (B5)", unit: "mg", dailyValue: 5, group: "vitamins", usdaId: 1170 },
  { key: "vitamin_b6_mg", label: "Vitamin B6", unit: "mg", dailyValue: 1.7, group: "vitamins", usdaId: 1175 },
  { key: "biotin_mcg", label: "Biotin (B7)", unit: "mcg", dailyValue: 30, group: "vitamins", usdaId: 1176 },
  { key: "folate_mcg", label: "Folate (B9)", unit: "mcg", dailyValue: 400, group: "vitamins", usdaId: 1190 },
  { key: "vitamin_b12_mcg", label: "Vitamin B12", unit: "mcg", dailyValue: 2.4, group: "vitamins", usdaId: 1178 },
  { key: "choline_mg", label: "Choline", unit: "mg", dailyValue: 550, group: "vitamins", usdaId: 1180 },
  { key: "calcium_mg", label: "Calcium", unit: "mg", dailyValue: 1300, group: "minerals", usdaId: 1087 },
  { key: "iron_mg", label: "Iron", unit: "mg", dailyValue: 18, group: "minerals", usdaId: 1089 },
  { key: "magnesium_mg", label: "Magnesium", unit: "mg", dailyValue: 420, group: "minerals", usdaId: 1090 },
  { key: "phosphorus_mg", label: "Phosphorus", unit: "mg", dailyValue: 1250, group: "minerals", usdaId: 1091 },
  { key: "potassium_mg", label: "Potassium", unit: "mg", dailyValue: 4700, group: "minerals", usdaId: 1092 },
  { key: "sodium_mg", label: "Sodium", unit: "mg", dailyValue: 2300, group: "minerals", usdaId: 1093, column: "sodium_mg_per_100" },
  { key: "zinc_mg", label: "Zinc", unit: "mg", dailyValue: 11, group: "minerals", usdaId: 1095 },
  { key: "copper_mg", label: "Copper", unit: "mg", dailyValue: 0.9, group: "minerals", usdaId: 1098 },
  { key: "manganese_mg", label: "Manganese", unit: "mg", dailyValue: 2.3, group: "minerals", usdaId: 1101 },
  { key: "selenium_mcg", label: "Selenium", unit: "mcg", dailyValue: 55, group: "minerals", usdaId: 1103 },
  { key: "iodine_mcg", label: "Iodine", unit: "mcg", dailyValue: 150, group: "minerals", usdaId: 1100 },
  { key: "fiber_g", label: "Fiber", unit: "g", dailyValue: 28, group: "other", usdaId: 1079, column: "fiber_g_per_100" },
  { key: "saturated_fat_g", label: "Saturated fat", unit: "g", dailyValue: 20, group: "other", usdaId: 1258, column: "sat_fat_g_per_100" },
  { key: "cholesterol_mg", label: "Cholesterol", unit: "mg", dailyValue: 300, group: "other", usdaId: 1253 },
] as const satisfies readonly MicronutrientInfo[];

type ExtraColumn = "fiber_g_per_100" | "sat_fat_g_per_100" | "sodium_mg_per_100";

type MicronutrientInfo = {
  key: string;
  label: string;
  unit: "g" | "mg" | "mcg";
  dailyValue: number;
  group: "vitamins" | "minerals" | "other";
  usdaId: number;
  /** The column of `foods` that already holds it. Every other one is in `food_nutrients`. */
  column?: ExtraColumn;
};

export type MicronutrientKey = (typeof MICRONUTRIENTS)[number]["key"];
export type Micronutrient = MicronutrientInfo & { key: MicronutrientKey };

type StoredMicronutrient = Exclude<(typeof MICRONUTRIENTS)[number], { column: string }>;
export type StoredMicronutrientKey = StoredMicronutrient["key"];

/** The ones in `food_nutrients`: all that `foods` has no column for. */
export const STORED_MICRONUTRIENTS = MICRONUTRIENTS.filter((nutrient): nutrient is StoredMicronutrient => !("column" in nutrient));

/** Amounts by nutrient, each in the unit its key ends with. One that is not there is unknown, which is not zero. */
export type MicronutrientAmounts = Partial<Record<StoredMicronutrientKey, number>>;

/** Micrograms in each unit. */
export const MICROGRAMS = { g: 1e6, mg: 1e3, mcg: 1 } as const;

/** How many are kept of an amount per 100: some are fractions of a milligram. */
export const MICRONUTRIENT_DECIMALS = 3;
const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** What a label states per serving, per 100 g or ml. */
export function micronutrientsPer100(perServing: MicronutrientAmounts, servingAmount: number): MicronutrientAmounts {
  const factor = per100Factor(servingAmount);
  return Object.fromEntries(Object.entries(perServing).map(([key, amount]) => [key, round3(amount * factor)]));
}

/** Whether 100 g or ml of a food can hold this much: 0 or more, and no more than its own weight. The database checks the same. */
export function isPossiblePer100(key: StoredMicronutrientKey, amount: number): boolean {
  const micrograms = amount * (key.endsWith("_mcg") ? MICROGRAMS.mcg : MICROGRAMS.mg);
  return micrograms >= 0 && micrograms <= 100 * MICROGRAMS.g;
}

/** What is known of a food per 100 g or ml. A nutrient that is not there is unknown, which is not zero. */
export type FoodMicronutrients = Pick<ExtraPer100, ExtraColumn> & {
  id: string;
  basis_unit: "g" | "ml";
  per_100: Partial<Record<string, number>> | null;
};

/** `amount` is as sold, also for food entered cooked, just as the food's numbers per 100 are. */
type EatenItem = { food_id: string | null; amount: number; basis_unit: "g" | "ml" };

export type MicronutrientTotal = {
  nutrient: Micronutrient;
  /** From the foods that list it; null when none does. */
  amount: number | null;
  /** How many of the foods eaten list it. */
  listed: number;
  of: number;
};

/** The totals of what was eaten, one for each of `MICRONUTRIENTS`, in their order. */
export function dayMicronutrients(items: readonly EatenItem[], foods: readonly FoodMicronutrients[]): MicronutrientTotal[] {
  const byId = new Map(foods.map((food) => [food.id, food]));
  return MICRONUTRIENTS.map((nutrient: Micronutrient) => {
    const known: number[] = [];
    for (const { food_id, amount, basis_unit } of items) {
      const food = food_id === null ? undefined : byId.get(food_id);
      if (!food || food.basis_unit !== basis_unit) continue;
      const per100 = nutrient.column ? food[nutrient.column] : food.per_100?.[nutrient.key];
      if (per100 != null) known.push((per100 * amount) / 100);
    }
    return {
      nutrient,
      amount: known.length > 0 ? known.reduce((sum, value) => sum + value, 0) : null,
      listed: known.length,
      of: items.length,
    };
  });
}

/** An amount as a whole percentage of the Daily Value. */
export const dvPercent = ({ dailyValue }: Pick<Micronutrient, "dailyValue">, amount: number): number =>
  Math.round((amount / dailyValue) * 100);
