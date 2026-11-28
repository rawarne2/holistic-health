import { describe, expect, it } from "vitest";
import {
  CaptureDraftSchema,
  CaptureRequestSchema,
  isCoherentDraft,
  normalizeDraft,
  normalizeMealItem,
  type CaptureDraft,
  type MealItemDraft,
} from "./index";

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
    const workout: CaptureDraft = { kind: "workout", meal: null, workout: { exercises: [{ name: "Squat", equipment: null, sets: [] }] }, question: null };
    expect(normalizeDraft(workout)).toBe(workout);
  });
});
