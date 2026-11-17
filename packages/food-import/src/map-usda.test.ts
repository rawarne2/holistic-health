import { describe, expect, it } from "vitest";
import { mapUsdaFood, type UsdaFood } from "./map-usda";

const nutrient = (id: number, amount: number) => ({ nutrient: { id }, amount });

// Shapes copied from real records in the 2018-04 SR Legacy, 2026-10 Foundation and 2024-10 Survey files.
const srLegacyEgg: UsdaFood = {
  dataType: "SR Legacy",
  fdcId: 171287,
  description: "Egg, whole, raw, fresh",
  foodNutrients: [
    nutrient(1008, 143),
    nutrient(1003, 12.56),
    nutrient(1004, 9.51),
    nutrient(1005, 0.72),
    nutrient(1079, 0),
    nutrient(2000, 0.37),
    nutrient(1258, 3.126),
    nutrient(1093, 142),
  ],
  foodPortions: [
    { sequenceNumber: 6, amount: 1, modifier: "medium", gramWeight: 44, measureUnit: { name: "undetermined" } },
    { sequenceNumber: 1, amount: 1, modifier: "large", gramWeight: 50, measureUnit: { name: "undetermined" } },
    { sequenceNumber: 5, amount: 1, modifier: "cup (4.86 large eggs)", gramWeight: 243, measureUnit: { name: "undetermined" } },
  ],
};

const foundationHummus: UsdaFood = {
  dataType: "Foundation",
  fdcId: 321358,
  description: "Hummus, commercial",
  foodNutrients: [nutrient(1008, 229), nutrient(1003, 7.35), nutrient(1004, 17.1), nutrient(1005, 14.9), nutrient(1063, 0.34)],
  foodPortions: [
    { sequenceNumber: 1, amount: 2, modifier: "", gramWeight: 33.9, measureUnit: { name: "tablespoon" } },
    { sequenceNumber: 1, amount: 1, gramWeight: 30, measureUnit: { name: "RACC" } },
  ],
};

const surveyMilk: UsdaFood = {
  dataType: "Survey (FNDDS)",
  fdcId: 2705385,
  description: "Milk, whole",
  foodNutrients: [nutrient(1008, 61), nutrient(1003, 3.27), nutrient(1004, 3.2), nutrient(1005, 4.63)],
  foodPortions: [
    { sequenceNumber: 2, modifier: "90000", gramWeight: 0, portionDescription: "Quantity not specified", measureUnit: { name: "undetermined" } },
    { sequenceNumber: 1, modifier: "10205", gramWeight: 244, portionDescription: "1 cup", measureUnit: { name: "undetermined" } },
    { sequenceNumber: 3, modifier: "30000", gramWeight: 30.5, portionDescription: "1 fl oz", measureUnit: { name: "undetermined" } },
  ],
};

describe("mapUsdaFood", () => {
  it("maps an SR Legacy food, splitting the description at the first comma", () => {
    expect(mapUsdaFood(srLegacyEgg)).toEqual({
      food: {
        source: "usda_sr_legacy",
        source_ref: "171287",
        name: "Egg",
        detail: "whole, raw, fresh",
        kcal_per_100: 143,
        protein_g_per_100: 12.56,
        carbs_g_per_100: 0.72,
        fat_g_per_100: 9.51,
        fiber_g_per_100: 0,
        sugar_g_per_100: 0.37,
        sat_fat_g_per_100: 3.13,
        sodium_mg_per_100: 142,
      },
      portions: [
        { label: "1 large", amount: 50, position: 0 },
        { label: "1 cup (4.86 large eggs)", amount: 243, position: 1 },
        { label: "1 medium", amount: 44, position: 2 },
      ],
    });
  });

  it("maps a Foundation food, using the older sugar nutrient and dropping RACC portions", () => {
    const mapped = mapUsdaFood(foundationHummus)!;
    expect(mapped.food).toMatchObject({
      source: "usda_foundation",
      name: "Hummus",
      detail: "commercial",
      sugar_g_per_100: 0.34,
      fiber_g_per_100: null,
      sodium_mg_per_100: null,
    });
    expect(mapped.portions).toEqual([{ label: "2 tablespoon", amount: 33.9, position: 0 }]);
  });

  it("maps a Survey food, taking portion names from portionDescription", () => {
    const mapped = mapUsdaFood(surveyMilk)!;
    expect(mapped.food).toMatchObject({ source: "usda_survey", source_ref: "2705385", name: "Milk", detail: "whole" });
    expect(mapped.portions).toEqual([
      { label: "1 cup", amount: 244, position: 0 },
      { label: "1 fl oz", amount: 30.5, position: 1 },
    ]);
  });

  it("keeps a description with no comma as the name alone", () => {
    expect(mapUsdaFood({ ...surveyMilk, description: "Kombucha" })!.food).toMatchObject({ name: "Kombucha", detail: null });
  });

  it("falls back to the Atwater energy values when plain energy is missing", () => {
    const record = { ...foundationHummus, foodNutrients: [nutrient(2047, 231), nutrient(2048, 240), nutrient(1003, 7)] };
    expect(mapUsdaFood(record)!.food.kcal_per_100).toBe(231);
  });

  it("never returns a negative macro (carbohydrate by difference can be below zero)", () => {
    const record = { ...srLegacyEgg, foodNutrients: [nutrient(1008, 100), nutrient(1005, -0.4)] };
    expect(mapUsdaFood(record)!.food.carbs_g_per_100).toBe(0);
  });

  it("removes duplicate portion labels", () => {
    const record = {
      ...srLegacyEgg,
      foodPortions: [
        { sequenceNumber: 1, amount: 1, modifier: "large", gramWeight: 50, measureUnit: { name: "undetermined" } },
        { sequenceNumber: 2, amount: 1, modifier: "Large", gramWeight: 51, measureUnit: { name: "undetermined" } },
      ],
    };
    expect(mapUsdaFood(record)!.portions).toEqual([{ label: "1 large", amount: 50, position: 0 }]);
  });

  it("skips a food with no energy value, an unknown data type, or a one-letter name", () => {
    expect(mapUsdaFood({ ...srLegacyEgg, foodNutrients: [nutrient(1003, 12)] })).toBeNull();
    expect(mapUsdaFood({ ...srLegacyEgg, dataType: "Branded" })).toBeNull();
    expect(mapUsdaFood({ ...srLegacyEgg, description: "X" })).toBeNull();
  });
});
