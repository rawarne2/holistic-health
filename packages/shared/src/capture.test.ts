import { describe, expect, it } from "vitest";
import { CaptureDraftSchema, CaptureRequestSchema, isCoherentDraft, mealTotals, type CaptureDraft } from "./index";

const egg = { name: "Scrambled eggs", quantity: 2, unit: "large", grams: 100, kcal: 180, protein_g: 12, carbs_g: 2, fat_g: 14, confidence: "medium" as const };
const toast = { name: "Wheat toast", quantity: 1, unit: "slice", grams: null, kcal: 80, protein_g: 4, carbs_g: 14, fat_g: 1, confidence: "high" as const };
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

describe("mealTotals", () => {
  it("sums calories and macros across items", () => {
    expect(mealTotals(mealDraft.meal!)).toEqual({ kcal: 260, protein_g: 16, carbs_g: 16, fat_g: 15 });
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
