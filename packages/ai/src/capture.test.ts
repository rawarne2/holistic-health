import { describe, expect, it } from "vitest";
import { CAPTURE_SYSTEM_PROMPT } from "./prompts/capture-system";
import { CaptureFailedError, captureText, DEFAULT_PHOTO_INSTRUCTION, WORKOUT_MODE_HINT, validateDraft } from "./capture";

const messyItem = {
  name: "  Bread ",
  detail: "  ",
  brand: "",
  search_terms: ["  bread   whole wheat ", "Bread Whole Wheat", "", "toast"],
  quantity: 1,
  unit: " slice ",
  grams: 30,
  confidence: "high",
  packaged: false,
  estimate_per_100: { kcal: 250, protein_g: 10, carbs_g: 45, fat_g: 3 },
  question: null,
};

describe("validateDraft", () => {
  it("returns the meal draft tidied by normalizeDraft", () => {
    const draft = validateDraft({
      kind: "meal",
      meal: { meal_type: "breakfast", items: [messyItem] },
      workout: null,
      question: null,
    });
    expect(draft.meal?.items[0]).toMatchObject({
      name: "Bread",
      detail: null,
      brand: null,
      search_terms: ["bread whole wheat", "toast"],
      unit: "slice",
    });
  });

  it("rejects output that does not match the draft schema", () => {
    expect(() => validateDraft({ kind: "meal" })).toThrow(CaptureFailedError);
  });
});

describe("captureText", () => {
  it("is the person's text, or the photo instruction, in any mode", () => {
    expect(captureText({ text: "two eggs" })).toBe("two eggs");
    expect(captureText({ text: "two eggs", mode: "any" })).toBe("two eggs");
    expect(captureText({ image: { media_type: "image/jpeg", data: "QUJD" } })).toBe(DEFAULT_PHOTO_INSTRUCTION);
  });

  it("puts the workout hint before the text, or before the photo instruction, in workout mode", () => {
    expect(WORKOUT_MODE_HINT).toBe("This capture is a workout: what the person did or a machine they are about to use.");
    expect(captureText({ text: "3x8 bench at 155", mode: "workout" })).toBe(`${WORKOUT_MODE_HINT}\n\n3x8 bench at 155`);
    expect(captureText({ image: { media_type: "image/png", data: "QUJD" }, mode: "workout" })).toBe(`${WORKOUT_MODE_HINT}\n\n${DEFAULT_PHOTO_INSTRUCTION}`);
  });
});

describe("CAPTURE_SYSTEM_PROMPT workout rules", () => {
  it("lists the muscle ids, the four kinds, and the set rules", () => {
    for (const text of ["upper_chest", "glute_max", "weight_reps", "bodyweight", "hold", "cardio", "is_warmup", "search_terms"]) {
      expect(CAPTURE_SYSTEM_PROMPT).toContain(text);
    }
  });
});
