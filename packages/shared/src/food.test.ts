import { describe, expect, it } from "vitest";
import {
  FoodSchema,
  caloriesLookOff,
  defaultPortion,
  mealTypeForHour,
  micronutrientsPer100,
  MICRONUTRIENT_DECIMALS,
  nutrientsFor,
  per100FromServing,
  perServing,
  sumNutrients,
  type Food,
} from "./index";

const egg: Food = {
  id: "10000000-0000-4000-8000-000000000001",
  name: "Egg",
  detail: "whole, raw, fresh",
  brand: null,
  source: "usda_sr_legacy",
  basis_unit: "g",
  kcal_per_100: 143,
  protein_g_per_100: 12.56,
  carbs_g_per_100: 0.72,
  fat_g_per_100: 9.51,
  serving_label: null,
  serving_amount: null,
  label_photo_path: null,
  is_mine: false,
  times_logged: 0,
  last_logged_at: null,
};

describe("FoodSchema", () => {
  it("accepts a row as the search function returns it", () => {
    expect(FoodSchema.parse(egg)).toEqual(egg);
  });
});

describe("nutrientsFor", () => {
  it("scales per-100 values to the amount and rounds to one decimal", () => {
    expect(nutrientsFor(egg, 50)).toEqual({ kcal: 71.5, protein_g: 6.3, carbs_g: 0.4, fat_g: 4.8 });
  });
  it("returns zeros for a zero amount", () => {
    expect(nutrientsFor(egg, 0)).toEqual({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  });
});

describe("sumNutrients", () => {
  it("adds items and rounds once at the end", () => {
    expect(sumNutrients([nutrientsFor(egg, 50), nutrientsFor(egg, 50)])).toEqual({
      kcal: 143,
      protein_g: 12.6,
      carbs_g: 0.8,
      fat_g: 9.6,
    });
  });
  it("is all zeros for no items", () => {
    expect(sumNutrients([])).toEqual({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  });
});

describe("defaultPortion", () => {
  it("prefers the first named portion", () => {
    expect(defaultPortion(egg, [{ label: "1 large", amount: 50 }, { label: "1 medium", amount: 44 }])).toEqual({
      label: "1 large",
      amount: 50,
    });
  });
  it("falls back to the food's serving", () => {
    expect(defaultPortion({ ...egg, serving_label: "2/3 cup", serving_amount: 55 }, [])).toEqual({
      label: "2/3 cup",
      amount: 55,
    });
  });
  it("falls back to 100 of the basis unit", () => {
    expect(defaultPortion(egg, [])).toEqual({ label: "100 g", amount: 100 });
  });
});

describe("per100FromServing", () => {
  it("converts a 40 g bar's per-serving values to per 100 g", () => {
    expect(per100FromServing({ kcal: 190, protein_g: 10, carbs_g: 20, fat_g: 8 }, 40)).toEqual({
      kcal_per_100: 475,
      protein_g_per_100: 25,
      carbs_g_per_100: 50,
      fat_g_per_100: 20,
    });
  });
});

describe("caloriesLookOff", () => {
  it("accepts calories close to 4 x protein + 4 x carbs + 9 x fat", () => {
    expect(caloriesLookOff({ kcal: 190, protein_g: 10, carbs_g: 20, fat_g: 8 })).toBe(false);
  });
  it("flags calories far from what the macros add up to", () => {
    expect(caloriesLookOff({ kcal: 400, protein_g: 10, carbs_g: 20, fat_g: 8 })).toBe(true);
  });
  it("does not flag small foods where the difference is a few calories", () => {
    expect(caloriesLookOff({ kcal: 5, protein_g: 0, carbs_g: 0, fat_g: 0 })).toBe(false);
  });
});

describe("mealTypeForHour", () => {
  it.each([
    [7, "breakfast"],
    [10, "breakfast"],
    [12, "lunch"],
    [18, "dinner"],
    [22, "snack"],
    [2, "snack"],
  ])("hour %i is %s", (hour, meal) => {
    expect(mealTypeForHour(hour)).toBe(meal);
  });
});

describe("perServing", () => {
  const typed = [0, 0.1, 0.5, 1, 1.3, 2.75, 8, 12.5, 33, 120, 199.9, 2400];
  const servings = [0.5, 1, 3, 15, 28, 28.35, 30, 40, 55, 170, 236.6, 240, 500, 1000];

  it("gives back what was typed on a label", () => {
    // 8 g in 30 g is stored as 26.67 per 100, which is 8.001 in 30 g.
    expect(perServing(26.67, 30)).toBe(8);
    expect(perServing(0, 30)).toBe(0);
    expect(perServing(42.86, 28)).toBe(12);
  });

  it("converts back to exactly the stored number, so saving again changes nothing", () => {
    for (const serving of servings) {
      for (const amount of typed) {
        const stored = per100FromServing({ kcal: amount, protein_g: 0, carbs_g: 0, fat_g: 0, sodium_mg: amount }, serving);
        const again = perServing(stored.kcal_per_100, serving);
        const resaved = per100FromServing({ kcal: again, protein_g: 0, carbs_g: 0, fat_g: 0, sodium_mg: again }, serving);
        expect(resaved, `${amount} in ${serving}`).toEqual(stored);
      }
    }
  });

  it("does the same for vitamins and minerals, which keep three decimals", () => {
    for (const serving of servings) {
      for (const amount of [...typed, 0.012, 0.6]) {
        const stored = micronutrientsPer100({ iron_mg: amount }, serving);
        const again = perServing(stored.iron_mg!, serving, MICRONUTRIENT_DECIMALS);
        expect(micronutrientsPer100({ iron_mg: again }, serving), `${amount} in ${serving}`).toEqual(stored);
      }
    }
  });
});
