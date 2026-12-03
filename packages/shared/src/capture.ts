import { z } from "zod";

import { EXERCISE_KINDS } from "./exercise";
import { normalizeMuscles } from "./muscles";

export const ConfidenceSchema = z.enum(["low", "medium", "high"]);

/** One tap answer to an item's question: the detail it adds and how to find that food in the database. */
export const QuestionAnswerSchema = z.object({
  label: z.string(),
  detail: z.string(),
  search_terms: z.array(z.string()),
});

/** The one question an item may carry, asked only when the answer changes its calories by about 20% or more. */
export const ItemQuestionSchema = z.object({
  text: z.string(),
  answers: z.array(QuestionAnswerSchema),
});

/** The AI's rough numbers per 100 g, used only when no database food matches. */
export const EstimatePer100Schema = z.object({
  kcal: z.number(),
  protein_g: z.number(),
  carbs_g: z.number(),
  fat_g: z.number(),
});

export const MealItemDraftSchema = z.object({
  name: z.string(),
  detail: z.string().nullable(),
  brand: z.string().nullable(),
  /** Most specific first. */
  search_terms: z.array(z.string()),
  quantity: z.number(),
  unit: z.string(),
  /** The eaten weight (cooked, for foods that are cooked). */
  grams: z.number().nullable(),
  confidence: ConfidenceSchema,
  packaged: z.boolean(),
  estimate_per_100: EstimatePer100Schema,
  question: ItemQuestionSchema.nullable(),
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
  distance: z.number().nullable(),
  distance_unit: z.enum(["mi", "km"]),
  is_warmup: z.boolean(),
});

export const WorkoutExerciseDraftSchema = z.object({
  name: z.string(),
  /** In the exercise library's words, most specific first, equipment first when known. */
  search_terms: z.array(z.string()),
  equipment: z.string().nullable(),
  kind: z.enum(EXERCISE_KINDS),
  /** A muscle id from the app's list; normalization drops ids it does not know. */
  main_muscle: z.string().nullable(),
  secondary_muscles: z.array(z.string()),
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
export type WorkoutSetDraft = z.infer<typeof WorkoutSetDraftSchema>;
export type WorkoutExerciseDraft = z.infer<typeof WorkoutExerciseDraftSchema>;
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

export type QuestionAnswer = z.infer<typeof QuestionAnswerSchema>;
export type ItemQuestion = z.infer<typeof ItemQuestionSchema>;

export const MAX_SEARCH_TERMS = 4;
export const MAX_ANSWERS = 4;

const blankToNull = (text: string | null): string | null => {
  const trimmed = text?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

/** Distinct (ignoring case), tidied, non-empty terms, at most four. */
function cleanTerms(terms: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const term of terms) {
    const tidy = term.trim().replace(/\s+/g, " ");
    const key = tidy.toLowerCase();
    if (tidy === "" || seen.has(key)) continue;
    seen.add(key);
    kept.push(tidy);
  }
  return kept.slice(0, MAX_SEARCH_TERMS);
}

function cleanQuestion(question: ItemQuestion | null): ItemQuestion | null {
  if (!question || question.text.trim() === "") return null;
  const answers = question.answers
    .map((answer) => ({ label: answer.label.trim(), detail: answer.detail.trim(), search_terms: cleanTerms(answer.search_terms) }))
    // The app adds its own "Not sure".
    .filter((answer) => answer.label !== "" && answer.label.toLowerCase() !== "not sure" && answer.search_terms.length > 0);
  if (answers.length < 2) return null;
  return { text: question.text.trim(), answers: answers.slice(0, MAX_ANSWERS) };
}

/** A meal item tidied for use: trimmed text, up to four distinct search terms, and a question only when it has 2-4 answers. */
export function normalizeMealItem(item: MealItemDraft): MealItemDraft {
  const name = item.name.trim() || "Food";
  const detail = blankToNull(item.detail);
  const terms = cleanTerms(item.search_terms);
  return {
    ...item,
    name,
    detail,
    brand: blankToNull(item.brand),
    search_terms: terms.length > 0 ? terms : [detail ? `${name} ${detail}` : name],
    unit: item.unit.trim(),
    question: cleanQuestion(item.question),
  };
}

/** The number, or null when it is negative (the database rejects negatives; a bad guess should not cost the whole capture). */
const nonNegative = (n: number | null): number | null => (n !== null && n < 0 ? null : n);

const normalizeWorkoutSet = (set: WorkoutSetDraft): WorkoutSetDraft => ({
  ...set,
  reps: nonNegative(set.reps),
  weight: nonNegative(set.weight),
  duration_seconds: nonNegative(set.duration_seconds),
  distance: nonNegative(set.distance),
});

/** A workout exercise tidied for use: trimmed name and equipment, no negative set numbers, search terms (the name, with equipment first, if none), and known muscle ids only. */
export function normalizeWorkoutExercise(exercise: WorkoutExerciseDraft): WorkoutExerciseDraft {
  const name = exercise.name.trim() || "Exercise";
  const equipment = blankToNull(exercise.equipment);
  const terms = cleanTerms(exercise.search_terms);
  const muscles = normalizeMuscles(exercise.main_muscle, exercise.secondary_muscles);
  return {
    ...exercise,
    name,
    equipment,
    search_terms: terms.length > 0 ? terms : [equipment ? `${equipment} ${name}` : name],
    main_muscle: muscles.main,
    secondary_muscles: muscles.secondary,
    sets: exercise.sets.map(normalizeWorkoutSet),
  };
}

/** The draft with every meal item and workout exercise normalized; an unclear draft is returned as is. */
export function normalizeDraft(draft: CaptureDraft): CaptureDraft {
  if (!draft.meal && !draft.workout) return draft;
  return {
    ...draft,
    meal: draft.meal && { ...draft.meal, items: draft.meal.items.map(normalizeMealItem) },
    workout: draft.workout && { ...draft.workout, exercises: draft.workout.exercises.map(normalizeWorkoutExercise) },
  };
}
