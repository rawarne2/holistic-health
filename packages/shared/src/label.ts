import { z } from "zod";
import { CaptureImageSchema } from "./capture-request";
import { SoldStateSchema } from "./cooked";
import { MICROGRAMS, STORED_MICRONUTRIENTS, type MicronutrientAmounts } from "./micronutrients";

const LabelNumbersSchema = z.object({
  is_nutrition_label: z.boolean(),
  product_name: z.string().nullable(),
  brand: z.string().nullable(),
  serving_label: z.string().nullable(),
  serving_amount: z.number().nullable(),
  serving_unit: z.enum(["g", "ml"]).nullable(),
  /** How the serving describes the food as sold (dry pasta, unpopped kernels, drained tuna); null if it does not say. */
  sold_state: SoldStateSchema.nullable(),
  servings_per_container: z.number().nullable(),
  kcal: z.number().nullable(),
  protein_g: z.number().nullable(),
  carbs_g: z.number().nullable(),
  fat_g: z.number().nullable(),
  sat_fat_g: z.number().nullable(),
  fiber_g: z.number().nullable(),
  sugar_g: z.number().nullable(),
  sodium_mg: z.number().nullable(),
});

/** A vitamin or mineral as the label prints it: an amount, a percentage of the Daily Value, or both. */
const PrintedNutrientSchema = z.object({
  nutrient: z.enum(STORED_MICRONUTRIENTS.map(({ label }) => label)),
  amount: z.number().nullable(),
  unit: z.enum(["g", "mg", "mcg", "IU"]).nullable(),
  percent_dv: z.number().nullable(),
});

/** What the AI is asked for: everything as printed. `labelDraftFromRead` makes the draft of it. */
export const LabelReadSchema = LabelNumbersSchema.extend({ vitamins_and_minerals: z.array(PrintedNutrientSchema) });

/** What was read from a nutrition label. A null value means "could not read it". */
export const LabelDraftSchema = LabelNumbersSchema.extend({
  /** Per serving, by the keys of `MicronutrientAmounts`. Only what was read; absent when nothing was. */
  micronutrients: z.record(z.string(), z.number()).optional(),
});

export type LabelDraft = z.infer<typeof LabelDraftSchema>;

/** Micrograms of vitamin D in one IU. An IU of vitamin A or E depends on its form, so those cannot be converted. */
const VITAMIN_D_IU = 0.025;

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/**
 * The vitamins and minerals read from a label, per serving, in the units they are stored in. The percentage of the
 * Daily Value counts only when no amount is printed. What cannot be used is left out, and never costs the rest.
 */
export function labelMicronutrients(printed: unknown): MicronutrientAmounts {
  const amounts: MicronutrientAmounts = {};
  for (const entry of Array.isArray(printed) ? printed : []) {
    const parsed = PrintedNutrientSchema.safeParse(entry);
    if (!parsed.success) continue;
    const { nutrient: name, amount, unit, percent_dv } = parsed.data;
    const nutrient = STORED_MICRONUTRIENTS.find(({ label }) => label === name)!;
    let value: number | null = null;
    if (amount === null) value = percent_dv === null ? null : (percent_dv / 100) * nutrient.dailyValue;
    else if (unit === "IU") value = nutrient.key === "vitamin_d_mcg" ? amount * VITAMIN_D_IU : null;
    else if (unit !== null) value = (amount * MICROGRAMS[unit]) / MICROGRAMS[nutrient.unit];
    if (value !== null && value >= 0) amounts[nutrient.key] ??= round3(value);
  }
  return amounts;
}

/** The draft of what the AI answered, or null when it does not hold a label's fields. */
export function labelDraftFromRead(read: unknown): LabelDraft | null {
  const numbers = LabelNumbersSchema.safeParse(read);
  if (!numbers.success) return null;
  const micronutrients = labelMicronutrients((read as { vitamins_and_minerals?: unknown }).vitamins_and_minerals);
  return Object.keys(micronutrients).length > 0 ? { ...numbers.data, micronutrients } : numbers.data;
}

/** A nutrition label photo, plus an optional photo of the package front to help name the food. */
export const LabelRequestSchema = z.object({
  label: CaptureImageSchema,
  front: CaptureImageSchema.optional(),
});

export type LabelRequest = z.infer<typeof LabelRequestSchema>;

const REQUIRED_TO_SAVE = ["serving_label", "serving_amount", "serving_unit", "kcal"] as const;

/** The fields a food cannot be saved without that the AI could not read. */
export function labelMissingFields(draft: LabelDraft): (typeof REQUIRED_TO_SAVE)[number][] {
  return REQUIRED_TO_SAVE.filter((field) => draft[field] === null);
}
