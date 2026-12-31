import { describe, expect, it } from "vitest";

import {
  foodFromOffProduct,
  isNormalizedBarcode,
  isStoreBarcode as functionIsStoreBarcode,
  nutrientsFromOffProduct,
  OFF_NUTRIENTS,
} from "../../../supabase/functions/barcode-lookup/off";
import { isStoreBarcode, STORED_MICRONUTRIENTS } from "./index";

const CODE = "0036000291452";

const product = (over: Record<string, unknown> = {}, nutriments: Record<string, unknown> = {}) => ({
  product_name: "Fusilli",
  brands: "Barilla, Barilla Group",
  product_quantity_unit: "g",
  serving_size: "2 oz (56 g)",
  serving_quantity: 56,
  nutriments: {
    "energy-kcal_100g": 357,
    proteins_100g: 12.5,
    carbohydrates_100g: 71.4,
    fat_100g: 1.8,
    fiber_100g: 3.6,
    sugars_100g: 3.6,
    "saturated-fat_100g": 0.4,
    sodium_100g: 0.005,
    ...nutriments,
  },
  ...over,
});

describe("foodFromOffProduct", () => {
  it("maps a complete product to a shared food and its serving portion", () => {
    expect(foodFromOffProduct(CODE, product())).toEqual({
      food: {
        source: "open_food_facts",
        source_ref: CODE,
        barcode: CODE,
        name: "Fusilli",
        detail: null,
        brand: "Barilla",
        basis_unit: "g",
        kcal_per_100: 357,
        protein_g_per_100: 12.5,
        carbs_g_per_100: 71.4,
        fat_g_per_100: 1.8,
        fiber_g_per_100: 3.6,
        sugar_g_per_100: 3.6,
        sat_fat_g_per_100: 0.4,
        sodium_mg_per_100: 5,
        serving_label: "2 oz (56 g)",
        serving_amount: 56,
      },
      portion: { label: "2 oz (56 g)", amount: 56 },
    });
  });

  it("prefers the English name and falls back to the generic name", () => {
    expect(foodFromOffProduct(CODE, product({ product_name_en: "Fusilli pasta" }))?.food.name).toBe("Fusilli pasta");
    expect(foodFromOffProduct(CODE, product({ product_name: "", generic_name: "Pasta" }))?.food.name).toBe("Pasta");
  });

  it("works out kcal from kJ when kcal is missing", () => {
    const mapped = foodFromOffProduct(CODE, product({}, { "energy-kcal_100g": undefined, "energy-kj_100g": 1494 }));
    expect(mapped?.food.kcal_per_100).toBe(357.07);
  });

  it("accepts numbers sent as strings", () => {
    expect(foodFromOffProduct(CODE, product({ serving_quantity: "56" }, { proteins_100g: "12.5" }))?.food.protein_g_per_100).toBe(12.5);
  });

  it("uses 100 of the unit when there is no usable serving, and ml for drinks", () => {
    const drink = foodFromOffProduct(CODE, product({ product_quantity_unit: "ml", serving_size: undefined, serving_quantity: undefined }));
    expect(drink?.food).toMatchObject({ basis_unit: "ml", serving_label: "100 ml", serving_amount: 100 });
    expect(drink?.portion).toEqual({ label: "100 ml", amount: 100 });
  });

  it("leaves optional nutrients null when missing", () => {
    const mapped = foodFromOffProduct(CODE, product({}, { fiber_100g: undefined, sodium_100g: undefined }));
    expect(mapped?.food).toMatchObject({ fiber_g_per_100: null, sodium_mg_per_100: null });
  });

  it("rejects products it cannot trust", () => {
    expect(foodFromOffProduct(CODE, null)).toBeNull();
    expect(foodFromOffProduct(CODE, product({ product_name: "", generic_name: "" }))).toBeNull();
    expect(foodFromOffProduct(CODE, product({ nutriments: undefined }))).toBeNull();
    expect(foodFromOffProduct(CODE, product({}, { "energy-kcal_100g": undefined }))).toBeNull();
    expect(foodFromOffProduct(CODE, product({}, { proteins_100g: undefined }))).toBeNull();
    expect(foodFromOffProduct(CODE, product({}, { "energy-kcal_100g": 1200 }))).toBeNull();
    expect(foodFromOffProduct(CODE, product({}, { fat_100g: -1 }))).toBeNull();
    expect(foodFromOffProduct(CODE, product({}, { proteins_100g: 60, carbohydrates_100g: 60 }))).toBeNull();
  });
});

describe("nutrientsFromOffProduct", () => {
  const from = (nutriments: Record<string, unknown>) => nutrientsFromOffProduct(product({}, nutriments));

  it("turns grams per 100 into each nutrient's own unit", () => {
    // Almond milk with 450 mg calcium and 0.7 mg iron in 240 ml, as Open Food Facts lists it.
    expect(
      from({ calcium_100g: 0.1875, iron_100g: 0.000291666666666667, "vitamin-d_100g": 0.0000020833, potassium_100g: "0.0666666666666667" }),
    ).toEqual({ calcium_mg: 187.5, iron_mg: 0.292, vitamin_d_mcg: 2.083, potassium_mg: 66.667 });
  });

  it("leaves out what is not listed: unknown, never 0", () => {
    expect(from({})).toEqual({});
    expect(from({ calcium_100g: "", iron_100g: null })).toEqual({});
    for (const nothing of [null, undefined, {}, { nutriments: null }]) expect(nutrientsFromOffProduct(nothing)).toEqual({});
  });

  it("believes no 0: products have zeros for what their label prints, and for what it does not", () => {
    const zeros = Object.fromEntries(OFF_NUTRIENTS.map(({ off }) => [`${off}_100g`, 0]));
    expect(from(zeros)).toEqual({});
    // Almond Breeze, 0041570054161: its label lists vitamin D.
    expect(from({ "vitamin-d_100g": 0, cholesterol_100g: "0", calcium_100g: 0.1875 })).toEqual({ calcium_mg: 187.5 });
  });

  it("makes a value no food has unknown, such as milligrams entered as grams", () => {
    expect(from({ calcium_100g: 50, iron_100g: 2, "vitamin-d_100g": 0.0025, zinc_100g: -0.001, magnesium_100g: 0.05 })).toEqual({ magnesium_mg: 50 });
  });

  it("keeps the richest real foods", () => {
    // Nutritional yeast, cod liver oil's vitamin D, and Brazil nuts.
    expect(from({ "vitamin-b1_100g": 0.06, "vitamin-d_100g": 0.00025, selenium_100g: 0.001917 })).toEqual({
      thiamin_mg: 60,
      vitamin_d_mcg: 250,
      selenium_mcg: 1917,
    });
  });

  it("does not take vitamins A and C, which it may have worked out from outdated Daily Values", () => {
    expect(from({ "vitamin-a_100g": 0.00015, "vitamin-c_100g": 0.006 })).toEqual({});
  });

  it("knows the same nutrients and Daily Values as the app (off.ts cannot import them)", () => {
    const theirs = OFF_NUTRIENTS.map(({ key, dailyValue }) => ({ key, dailyValue }));
    const ours = STORED_MICRONUTRIENTS.filter(({ key }) => key !== "vitamin_a_mcg" && key !== "vitamin_c_mg");
    expect(theirs).toEqual(ours.map(({ key, dailyValue }) => ({ key, dailyValue })));
  });
});

describe("isNormalizedBarcode", () => {
  it("accepts 8 or 13 digits only", () => {
    expect(isNormalizedBarcode(CODE)).toBe(true);
    expect(isNormalizedBarcode("96385074")).toBe(true);
    expect(isNormalizedBarcode("036000291452")).toBe(false);
    expect(isNormalizedBarcode("abc")).toBe(false);
    expect(isNormalizedBarcode(42)).toBe(false);
  });
});

describe("the function's isStoreBarcode", () => {
  it("agrees with @hh/shared (off.ts cannot import it, so it keeps its own copy)", () => {
    const codes = ["2000000000008", "0212345000006", "0412345000004", "21234567", "3017620422003", "0036000291452", "96385074", "0512345000002"];
    for (const code of codes) expect(functionIsStoreBarcode(code)).toBe(isStoreBarcode(code));
  });
});
