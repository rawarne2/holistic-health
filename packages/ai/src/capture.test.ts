import { describe, expect, it } from "vitest";
import { CaptureFailedError, validateDraft } from "./capture";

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
