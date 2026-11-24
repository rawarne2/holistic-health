import { z } from "zod";
import { CaptureImageSchema } from "./capture-request";
import { SoldStateSchema } from "./cooked";

/** What the AI read from a nutrition label. A null value means "could not read it". */
export const LabelDraftSchema = z.object({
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

export type LabelDraft = z.infer<typeof LabelDraftSchema>;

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
