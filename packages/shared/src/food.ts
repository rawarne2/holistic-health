import { z } from "zod";

import { StoredCookedKindSchema } from "./cooked";

export const FoodSourceSchema = z.enum([
  "usda_foundation",
  "usda_sr_legacy",
  "usda_survey",
  "open_food_facts",
  "label",
  "manual",
]);

/** A food as `search_foods` and `my_foods` return it. Nutrients are per 100 g or 100 ml. */
export const FoodSchema = z.object({
  id: z.string(),
  name: z.string(),
  detail: z.string().nullable(),
  brand: z.string().nullable(),
  source: FoodSourceSchema,
  basis_unit: z.enum(["g", "ml"]),
  kcal_per_100: z.number(),
  protein_g_per_100: z.number(),
  carbs_g_per_100: z.number(),
  fat_g_per_100: z.number(),
  serving_label: z.string().nullable(),
  serving_amount: z.number().nullable(),
  label_photo_path: z.string().nullable(),
  /** The food's "Cooks like" choice; null or absent means guess from the name (shared foods). */
  cooked_kind: StoredCookedKindSchema.nullish(),
  is_mine: z.boolean(),
  times_logged: z.number(),
  last_logged_at: z.string().nullable(),
});

export const PortionSchema = z.object({ label: z.string(), amount: z.number().positive() });

export const MealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);

export type Food = z.infer<typeof FoodSchema>;
export type Portion = z.infer<typeof PortionSchema>;
export type MealType = z.infer<typeof MealTypeSchema>;
export type Nutrients = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
export type Per100 = Pick<Food, "kcal_per_100" | "protein_g_per_100" | "carbs_g_per_100" | "fat_g_per_100">;

const round1 = (value: number) => Math.round(value * 10) / 10;
const round2 = (value: number) => Math.round(value * 100) / 100;

/** Calories and macros for `amount` grams or millilitres of a food. */
export function nutrientsFor(food: Per100, amount: number): Nutrients {
  const factor = amount / 100;
  return {
    kcal: round1(food.kcal_per_100 * factor),
    protein_g: round1(food.protein_g_per_100 * factor),
    carbs_g: round1(food.carbs_g_per_100 * factor),
    fat_g: round1(food.fat_g_per_100 * factor),
  };
}

export function sumNutrients(items: Nutrients[]): Nutrients {
  const total = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const item of items) {
    total.kcal += item.kcal;
    total.protein_g += item.protein_g;
    total.carbs_g += item.carbs_g;
    total.fat_g += item.fat_g;
  }
  return {
    kcal: round1(total.kcal),
    protein_g: round1(total.protein_g),
    carbs_g: round1(total.carbs_g),
    fat_g: round1(total.fat_g),
  };
}

/** The portion to preselect: a named portion, else the food's serving, else 100 of its unit. */
export function defaultPortion(
  food: Pick<Food, "serving_label" | "serving_amount" | "basis_unit">,
  portions: Portion[],
): Portion {
  if (portions.length > 0) return portions[0];
  if (food.serving_label && food.serving_amount) return { label: food.serving_label, amount: food.serving_amount };
  return { label: `100 ${food.basis_unit}`, amount: 100 };
}

/** Nutrients a label may list beyond calories and macros. Null means "not on the label". */
export type ExtraNutrients = {
  fiber_g?: number | null;
  sugar_g?: number | null;
  sat_fat_g?: number | null;
  sodium_mg?: number | null;
};

export type ExtraPer100 = {
  fiber_g_per_100?: number | null;
  sugar_g_per_100?: number | null;
  sat_fat_g_per_100?: number | null;
  sodium_mg_per_100?: number | null;
};

/** What turns an amount per serving into one per 100 g or ml. */
export const per100Factor = (servingAmount: number): number => 100 / servingAmount;

const EXTRA_KEYS = ["fiber_g", "sugar_g", "sat_fat_g", "sodium_mg"] as const;

/**
 * Converts what a label states per serving into the per-100 values foods are stored with.
 * Optional nutrients are converted only when given; a null stays null.
 */
export function per100FromServing(perServing: Nutrients & ExtraNutrients, servingAmount: number): Per100 & ExtraPer100 {
  const factor = per100Factor(servingAmount);
  const result: Per100 & ExtraPer100 = {
    kcal_per_100: round2(perServing.kcal * factor),
    protein_g_per_100: round2(perServing.protein_g * factor),
    carbs_g_per_100: round2(perServing.carbs_g * factor),
    fat_g_per_100: round2(perServing.fat_g * factor),
  };
  for (const key of EXTRA_KEYS) {
    const value = perServing[key];
    if (value !== undefined) result[`${key}_per_100`] = value === null ? null : round2(value * factor);
  }
  return result;
}

/**
 * The other way: a stored amount per 100, per serving. The shortest number that converts back to exactly the stored
 * one, so it reads as it was typed, and saving a food again unchanged changes nothing. `decimals` is how many are stored.
 */
export function perServing(per100: number, servingAmount: number, decimals = 2): number {
  const factor = per100Factor(servingAmount);
  const exact = per100 / factor;
  const stored = (value: number) => Math.round(value * factor * 10 ** decimals) / 10 ** decimals;
  for (let digits = 0; digits <= 8; digits++) {
    const short = Number(exact.toFixed(digits));
    if (stored(short) === per100) return short;
  }
  return exact;
}

/**
 * True when the calories are far from 4 x protein + 4 x carbs + 9 x fat, which usually
 * means a typo or a misread label. Differences under 20 kcal are ignored.
 */
export function caloriesLookOff(values: Nutrients): boolean {
  const fromMacros = 4 * values.protein_g + 4 * values.carbs_g + 9 * values.fat_g;
  const difference = Math.abs(values.kcal - fromMacros);
  return difference > 20 && difference > 0.2 * Math.max(values.kcal, fromMacros);
}

/** The meal to preselect for an hour of the day (0-23). */
export function mealTypeForHour(hour: number): MealType {
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 15 && hour < 21) return "dinner";
  return "snack";
}
