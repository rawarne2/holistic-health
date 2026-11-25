import { describe, expect, it } from "vitest";

import { foodFromOffProduct, isNormalizedBarcode, isStoreBarcode as functionIsStoreBarcode } from "../../../supabase/functions/barcode-lookup/off";
import { isStoreBarcode } from "./index";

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
