import { describe, expect, it } from "vitest";
import {
  CaptureDraftSchema,
  CaptureRequestSchema,
  isCoherentDraft,
  normalizeDraft,
  normalizeMealItem,
  WorkoutExerciseDraftSchema,
  WorkoutSetDraftSchema,
  type CaptureDraft,
  type MealItemDraft,
  type WorkoutExerciseDraft,
} from "./index";

const benchSet = {
  reps: 8,
  weight: 155,
  weight_unit: "lb" as const,
  duration_seconds: null,
  distance: null,
  distance_unit: "mi" as const,
  is_warmup: false,
};
const bench: WorkoutExerciseDraft = {
  name: "Bench press",
  search_terms: ["barbell bench press", "bench press"],
  equipment: null,
  kind: "weight_reps",
  main_muscle: "mid_chest",
  secondary_muscles: [],
  sets: [benchSet],
};

const egg: MealItemDraft = {
  name: "Egg",
  detail: "scrambled",
  brand: null,
  search_terms: ["egg scrambled", "egg"],
  quantity: 2,
  unit: "large",
  grams: 100,
  confidence: "medium",
  packaged: false,
  estimate_per_100: { kcal: 149, protein_g: 10, carbs_g: 1.6, fat_g: 11 },
  question: null,
};
const toast: MealItemDraft = {
  ...egg,
  name: "Bread",
  detail: "whole wheat, toasted",
  search_terms: ["bread whole wheat toasted"],
  quantity: 1,
  unit: "slice",
  grams: null,
  confidence: "high",
  estimate_per_100: { kcal: 306, protein_g: 16, carbs_g: 51, fat_g: 4.3 },
};
const mealDraft: CaptureDraft = { kind: "meal", meal: { meal_type: "breakfast", items: [egg, toast] }, workout: null, question: null };

describe("CaptureDraftSchema", () => {
  it("accepts a meal draft", () => {
    expect(CaptureDraftSchema.parse(mealDraft)).toEqual(mealDraft);
  });
  it("rejects an unknown kind", () => {
    expect(CaptureDraftSchema.safeParse({ ...mealDraft, kind: "sleep" }).success).toBe(false);
  });
});

describe("isCoherentDraft", () => {
  it("is true when the section matching kind is filled", () => {
    expect(isCoherentDraft(mealDraft)).toBe(true);
  });
  it("is false for a meal with no items", () => {
    expect(isCoherentDraft({ ...mealDraft, meal: { meal_type: "lunch", items: [] } })).toBe(false);
  });
  it("is false for a workout with a null workout section", () => {
    expect(isCoherentDraft({ kind: "workout", meal: null, workout: null, question: null })).toBe(false);
  });
  it("is false for unclear with a blank question", () => {
    expect(isCoherentDraft({ kind: "unclear", meal: null, workout: null, question: "  " })).toBe(false);
  });
});

describe("CaptureRequestSchema", () => {
  it("accepts text only", () => {
    expect(CaptureRequestSchema.safeParse({ text: "two eggs and toast" }).success).toBe(true);
  });
  it("accepts an image only", () => {
    expect(CaptureRequestSchema.safeParse({ image: { media_type: "image/jpeg", data: "abc" } }).success).toBe(true);
  });
  it("rejects an empty request", () => {
    expect(CaptureRequestSchema.safeParse({}).success).toBe(false);
  });
  it("accepts mode workout and any, and rejects mode meal", () => {
    expect(CaptureRequestSchema.safeParse({ text: "bench", mode: "workout" }).success).toBe(true);
    expect(CaptureRequestSchema.safeParse({ text: "bench", mode: "any" }).success).toBe(true);
    expect(CaptureRequestSchema.safeParse({ text: "bench", mode: "meal" }).success).toBe(false);
  });
  it("rejects an unsupported image type", () => {
    expect(CaptureRequestSchema.safeParse({ image: { media_type: "image/gif", data: "abc" } }).success).toBe(false);
  });
});

describe("normalizeMealItem", () => {
  it("trims text and turns blank detail and brand into null", () => {
    const item = normalizeMealItem({ ...egg, name: "  Egg ", detail: "  ", brand: " ", unit: " large " });
    expect(item).toMatchObject({ name: "Egg", detail: null, brand: null, unit: "large" });
  });

  it("keeps up to four distinct search terms, tidying spaces", () => {
    const item = normalizeMealItem({ ...egg, search_terms: [" egg  scrambled ", "Egg scrambled", "", "egg", "eggs", "egg whole", "omelet"] });
    expect(item.search_terms).toEqual(["egg scrambled", "egg", "eggs", "egg whole"]);
  });

  it("falls back to the name and detail when there are no search terms", () => {
    expect(normalizeMealItem({ ...egg, search_terms: [" "] }).search_terms).toEqual(["Egg scrambled"]);
    expect(normalizeMealItem({ ...egg, detail: null, search_terms: [] }).search_terms).toEqual(["Egg"]);
  });

  it("names a nameless item Food", () => {
    expect(normalizeMealItem({ ...egg, name: " " }).name).toBe("Food");
  });

  const milkQuestion = {
    text: " Which milk? ",
    answers: [
      { label: "Whole", detail: "whole", search_terms: ["milk whole"] },
      { label: "2%", detail: "reduced fat 2%", search_terms: ["milk reduced fat 2%"] },
      { label: "Not sure", detail: "", search_terms: ["milk"] },
    ],
  };

  it("drops a Not sure answer, since the app adds its own", () => {
    const item = normalizeMealItem({ ...egg, question: milkQuestion });
    expect(item.question).toEqual({ text: "Which milk?", answers: milkQuestion.answers.slice(0, 2) });
  });

  it("drops a question with fewer than two usable answers, and caps answers at four", () => {
    const one = { text: "Which?", answers: [milkQuestion.answers[0], { label: "Skim", detail: "skim", search_terms: [] }] };
    expect(normalizeMealItem({ ...egg, question: one }).question).toBeNull();
    const many = { text: "Which?", answers: ["A", "B", "C", "D", "E"].map((label) => ({ label, detail: label, search_terms: [label] })) };
    expect(normalizeMealItem({ ...egg, question: many }).question?.answers.map((a) => a.label)).toEqual(["A", "B", "C", "D"]);
  });

  it("drops a question with blank text", () => {
    expect(normalizeMealItem({ ...egg, question: { ...milkQuestion, text: " " } }).question).toBeNull();
  });
});

describe("normalizeDraft", () => {
  it("normalizes every meal item and leaves other drafts alone", () => {
    const messy: CaptureDraft = { ...mealDraft, meal: { meal_type: "breakfast", items: [{ ...egg, name: " Egg " }] } };
    expect(normalizeDraft(messy).meal!.items[0].name).toBe("Egg");
    const unclear: CaptureDraft = { kind: "unclear", meal: null, workout: null, question: "What was it?" };
    expect(normalizeDraft(unclear)).toBe(unclear);
  });

  it("tidies a workout: drops pecs from the muscles and fills search terms from the name and equipment", () => {
    const messy: CaptureDraft = {
      kind: "workout",
      meal: null,
      question: null,
      workout: {
        exercises: [
          {
            ...bench,
            name: "  Bench press ",
            equipment: "barbell",
            search_terms: [" "],
            main_muscle: "mid_chest",
            secondary_muscles: ["pecs", "front_delts", "triceps"],
          },
        ],
      },
    };
    expect(normalizeDraft(messy).workout!.exercises[0]).toMatchObject({
      name: "Bench press",
      search_terms: ["barbell Bench press"],
      main_muscle: "mid_chest",
      secondary_muscles: ["front_delts", "triceps"],
    });
  });

  it("keeps up to four distinct search terms, falls back to the bare name, and names a nameless exercise Exercise", () => {
    const draftOf = (over: Partial<WorkoutExerciseDraft>): CaptureDraft => ({
      kind: "workout",
      meal: null,
      question: null,
      workout: { exercises: [{ ...bench, ...over }] },
    });
    const terms = normalizeDraft(draftOf({ search_terms: ["bench press", "Bench Press", "barbell bench press"] })).workout!.exercises[0];
    expect(terms.search_terms).toEqual(["bench press", "barbell bench press"]);
    expect(normalizeDraft(draftOf({ search_terms: [], equipment: null })).workout!.exercises[0].search_terms).toEqual(["Bench press"]);
    const blank = normalizeDraft(draftOf({ name: " ", search_terms: [], equipment: null })).workout!.exercises[0];
    expect(blank.name).toBe("Exercise");
    expect(blank.search_terms).toEqual(["Exercise"]);
  });

  it("blanks an unknown main muscle and keeps a machine photo's empty sets", () => {
    const out = normalizeDraft({
      kind: "workout",
      meal: null,
      question: null,
      workout: { exercises: [{ ...bench, main_muscle: "pecs", secondary_muscles: [], equipment: "  ", sets: [] }] },
    }).workout!.exercises[0];
    expect(out).toMatchObject({ main_muscle: null, equipment: null, sets: [] });
  });
});

describe("normalizeDraft workout set numbers", () => {
  const normalizedSets = (sets: WorkoutExerciseDraft["sets"]) =>
    normalizeDraft({ kind: "workout", meal: null, question: null, workout: { exercises: [{ ...bench, sets }] } }).workout!.exercises[0].sets;

  it("turns a negative reps, weight, duration, or distance into null and keeps the rest of the set", () => {
    const [set] = normalizedSets([{ ...benchSet, reps: -3, weight: -155, duration_seconds: -60, distance: -1, is_warmup: true }]);
    expect(set).toEqual({ ...benchSet, reps: null, weight: null, duration_seconds: null, distance: null, is_warmup: true });
  });

  it("keeps zero, positive, and null numbers as they are", () => {
    const sets = [
      { ...benchSet, reps: 0, weight: 0, duration_seconds: 0, distance: 0 },
      { ...benchSet, reps: 10, weight: 22.5, duration_seconds: 45, distance: 1.5 },
      { ...benchSet, reps: null, weight: null, duration_seconds: null, distance: null },
    ];
    expect(normalizedSets(sets)).toEqual(sets);
  });

  it("only blanks the bad number, so the other sets of the workout survive", () => {
    const out = normalizedSets([{ ...benchSet, weight: -5 }, benchSet]);
    expect(out.map((set) => set.weight)).toEqual([null, 155]);
  });
});

describe("WorkoutExerciseDraftSchema", () => {
  it("accepts an exercise with cardio sets and a warmup", () => {
    const set = { reps: null, weight: null, weight_unit: "lb", duration_seconds: 1800, distance: 3, distance_unit: "mi", is_warmup: false };
    expect(WorkoutExerciseDraftSchema.parse({ ...bench, kind: "cardio", sets: [set] }).sets[0]).toEqual(set);
  });
  it("rejects an unknown kind and a km-less distance unit", () => {
    expect(WorkoutExerciseDraftSchema.safeParse({ ...bench, kind: "stretch" }).success).toBe(false);
    expect(WorkoutSetDraftSchema.safeParse({ ...benchSet, distance_unit: "ft" }).success).toBe(false);
  });
});
