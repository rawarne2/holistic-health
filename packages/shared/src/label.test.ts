import { describe, expect, it } from "vitest";
import { LabelDraftSchema, LabelRequestSchema, labelMissingFields, per100FromServing, type LabelDraft } from "./index";

const granola: LabelDraft = {
  is_nutrition_label: true,
  product_name: "Honey Almond Granola",
  brand: "Kirkland",
  serving_label: "2/3 cup",
  serving_amount: 55,
  serving_unit: "g",
  sold_state: null,
  servings_per_container: 18,
  kcal: 260,
  protein_g: 6,
  carbs_g: 36,
  fat_g: 11,
  sat_fat_g: 1,
  fiber_g: 4,
  sugar_g: 12,
  sodium_mg: 95,
};

describe("LabelDraftSchema", () => {
  it("accepts a sold state, and null when the serving does not say", () => {
    expect(LabelDraftSchema.parse(granola).sold_state).toBeNull();
    expect(LabelDraftSchema.parse({ ...granola, sold_state: "dry" }).sold_state).toBe("dry");
    expect(LabelDraftSchema.safeParse({ ...granola, sold_state: "cooked" }).success).toBe(false);
  });

  it("accepts a fully read label", () => {
    expect(LabelDraftSchema.parse(granola)).toEqual(granola);
  });
  it("accepts nulls for fields that could not be read", () => {
    expect(LabelDraftSchema.safeParse({ ...granola, product_name: null, sodium_mg: null }).success).toBe(true);
  });
  it("rejects a draft with a missing field", () => {
    const { kcal: _dropped, ...withoutKcal } = granola;
    expect(LabelDraftSchema.safeParse(withoutKcal).success).toBe(false);
  });
});

describe("labelMissingFields", () => {
  it("is empty when everything needed to save a food was read", () => {
    expect(labelMissingFields(granola)).toEqual([]);
  });
  it("lists only the required fields that are null", () => {
    expect(
      labelMissingFields({ ...granola, serving_amount: null, kcal: null, sodium_mg: null, product_name: null }),
    ).toEqual(["serving_amount", "kcal"]);
  });
});

describe("per100FromServing with label nutrients", () => {
  it("converts a drink measured in millilitres", () => {
    expect(per100FromServing({ kcal: 150, protein_g: 8, carbs_g: 12, fat_g: 8 }, 240)).toEqual({
      kcal_per_100: 62.5,
      protein_g_per_100: 3.33,
      carbs_g_per_100: 5,
      fat_g_per_100: 3.33,
    });
  });
  it("converts the optional nutrients and keeps unread ones null", () => {
    expect(
      per100FromServing({ kcal: 260, protein_g: 6, carbs_g: 36, fat_g: 11, fiber_g: 4, sugar_g: null, sat_fat_g: 1, sodium_mg: 95 }, 55),
    ).toEqual({
      kcal_per_100: 472.73,
      protein_g_per_100: 10.91,
      carbs_g_per_100: 65.45,
      fat_g_per_100: 20,
      fiber_g_per_100: 7.27,
      sugar_g_per_100: null,
      sat_fat_g_per_100: 1.82,
      sodium_mg_per_100: 172.73,
    });
  });
});

describe("LabelRequestSchema", () => {
  const photo = { media_type: "image/jpeg" as const, data: "QUJD" };
  it("accepts a label photo alone", () => {
    expect(LabelRequestSchema.safeParse({ label: photo }).success).toBe(true);
  });
  it("accepts a label photo with a front-of-package photo", () => {
    expect(LabelRequestSchema.safeParse({ label: photo, front: photo }).success).toBe(true);
  });
  it("rejects a request with no label photo", () => {
    expect(LabelRequestSchema.safeParse({ front: photo }).success).toBe(false);
  });
});
