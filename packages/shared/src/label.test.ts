import { describe, expect, it } from "vitest";
import {
  labelDraftFromRead,
  LabelDraftSchema,
  labelMicronutrients,
  LabelRequestSchema,
  labelMissingFields,
  MICRONUTRIENTS,
  per100FromServing,
  type LabelDraft,
} from "./index";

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

const printed = (nutrient: string, amount: number | null, unit: string | null, percent_dv: number | null = null) => ({
  nutrient,
  amount,
  unit,
  percent_dv,
});

describe("labelMicronutrients", () => {
  it("takes the amounts as printed", () => {
    const read = labelMicronutrients([
      printed("Vitamin D", 2, "mcg", 10),
      printed("Calcium", 260, "mg", 20),
      printed("Iron", 8, "mg", 45),
      printed("Potassium", 235, "mg", 6),
      printed("Cholesterol", 0, "mg", 0),
    ]);
    // 45% of 18 mg is 8.1: the printed amount is what counts.
    expect(read).toEqual({ vitamin_d_mcg: 2, calcium_mg: 260, iron_mg: 8, potassium_mg: 235, cholesterol_mg: 0 });
  });

  it("uses the percentage of the Daily Value only when no amount is printed", () => {
    expect(
      labelMicronutrients([printed("Vitamin C", null, null, 10), printed("Riboflavin (B2)", null, null, 5), printed("Zinc", null, null, 0)]),
    ).toEqual({ vitamin_c_mg: 9, riboflavin_mg: 0.065, zinc_mg: 0 });
    // Without its unit an amount says nothing, and the percentage is not a stand-in for a number that was misread.
    expect(labelMicronutrients([printed("Iron", 8, null, 45)])).toEqual({});
  });

  it("turns every Daily Value's 100% into that Daily Value", () => {
    for (const { key, label, dailyValue } of MICRONUTRIENTS) {
      const stored = !["sodium_mg", "fiber_g", "saturated_fat_g"].includes(key);
      expect(labelMicronutrients([printed(label, null, null, 100)])).toEqual(stored ? { [key]: dailyValue } : {});
    }
  });

  it("converts units, and IU only for vitamin D, where it means one thing", () => {
    expect(labelMicronutrients([printed("Calcium", 0.26, "g"), printed("Copper", 900, "mcg"), printed("Vitamin D", 400, "IU")])).toEqual({
      calcium_mg: 260,
      copper_mg: 0.9,
      vitamin_d_mcg: 10,
    });
    expect(labelMicronutrients([printed("Vitamin A", 500, "IU", 10), printed("Vitamin E", 30, "IU", 100)])).toEqual({});
  });

  it("leaves out what is not printed: unknown, never 0", () => {
    expect(labelMicronutrients([printed("Calcium", null, null, null)])).toEqual({});
    expect(labelMicronutrients([])).toEqual({});
  });

  it("keeps the first of two, such as per serving before per container", () => {
    expect(labelMicronutrients([printed("Iron", 2, "mg"), printed("Iron", 16, "mg")])).toEqual({ iron_mg: 2 });
  });

  it("skips what it cannot use and keeps the rest", () => {
    const odd = [null, "Iron", { nutrient: "Iron" }, printed("Chromium", 35, "mcg"), printed("Calcium", -5, "mg"), printed("Zinc", 2, "mg")];
    expect(labelMicronutrients(odd)).toEqual({ zinc_mg: 2 });
    for (const nothing of [undefined, null, "none", {}]) expect(labelMicronutrients(nothing)).toEqual({});
  });
});

describe("labelDraftFromRead", () => {
  it("adds the vitamins and minerals to what was read", () => {
    const draft = labelDraftFromRead({ ...granola, vitamins_and_minerals: [printed("Iron", 2, "mg", 10)] });
    expect(draft).toEqual({ ...granola, micronutrients: { iron_mg: 2 } });
    expect(LabelDraftSchema.parse(draft)).toEqual(draft);
  });

  it("reads the rest of the label as before when they are missing or make no sense", () => {
    expect(labelDraftFromRead(granola)).toEqual(granola);
    expect(labelDraftFromRead({ ...granola, vitamins_and_minerals: "none" })).toEqual(granola);
  });

  it("is null when the label itself was not read", () => {
    expect(labelDraftFromRead({ kcal: 100 })).toBeNull();
    expect(labelDraftFromRead(null)).toBeNull();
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
