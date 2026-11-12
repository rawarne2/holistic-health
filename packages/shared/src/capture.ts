import { z } from "zod";

export const ConfidenceSchema = z.enum(["low", "medium", "high"]);

export const MealItemDraftSchema = z.object({
  name: z.string(),
  quantity: z.number(),
  unit: z.string(),
  grams: z.number().nullable(),
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
  confidence: ConfidenceSchema,
});

export const MealDraftSchema = z.object({
  meal_type: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  items: z.array(MealItemDraftSchema),
});

export const WorkoutSetDraftSchema = z.object({
  reps: z.number().nullable(),
  weight: z.number().nullable(),
  weight_unit: z.enum(["lb", "kg"]),
  duration_seconds: z.number().nullable(),
});

export const WorkoutExerciseDraftSchema = z.object({
  name: z.string(),
  equipment: z.string().nullable(),
  sets: z.array(WorkoutSetDraftSchema),
});

export const WorkoutDraftSchema = z.object({
  exercises: z.array(WorkoutExerciseDraftSchema),
});

export const CaptureDraftSchema = z.object({
  kind: z.enum(["meal", "workout", "unclear"]),
  meal: MealDraftSchema.nullable(),
  workout: WorkoutDraftSchema.nullable(),
  question: z.string().nullable(),
});

export type MealItemDraft = z.infer<typeof MealItemDraftSchema>;
export type MealDraft = z.infer<typeof MealDraftSchema>;
export type WorkoutDraft = z.infer<typeof WorkoutDraftSchema>;
export type CaptureDraft = z.infer<typeof CaptureDraftSchema>;

export function isCoherentDraft(draft: CaptureDraft): boolean {
  switch (draft.kind) {
    case "meal":
      return draft.meal !== null && draft.meal.items.length > 0;
    case "workout":
      return draft.workout !== null && draft.workout.exercises.length > 0;
    case "unclear":
      return draft.question !== null && draft.question.trim().length > 0;
  }
}

export type MealTotals = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };

export function mealTotals(meal: MealDraft): MealTotals {
  const totals: MealTotals = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const item of meal.items) {
    totals.kcal += item.kcal;
    totals.protein_g += item.protein_g;
    totals.carbs_g += item.carbs_g;
    totals.fat_g += item.fat_g;
  }
  return totals;
}
