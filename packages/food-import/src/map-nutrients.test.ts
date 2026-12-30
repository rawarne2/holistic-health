import { describe, expect, it } from "vitest";
import { mapUsdaNutrients } from "./map-nutrients";
import type { UsdaFood } from "./map-usda";

const listed = (id: number, unitName: string, amount: number) => ({ nutrient: { id, unitName }, amount });
const ENERGY = listed(1008, "kcal", 100);

// Copied from the 2018-04 SR Legacy, 2026-10 Foundation and 2024-10 Survey files.
const srLegacyEgg: UsdaFood = {
  dataType: "SR Legacy",
  fdcId: 171287,
  description: "Egg, whole, raw, fresh",
  foodNutrients: [
    ENERGY,
    listed(1104, "IU", 540),
    listed(1106, "µg", 160),
    listed(1110, "IU", 82),
    listed(1114, "µg", 2),
    listed(1177, "µg", 47),
    listed(1186, "µg", 0),
    listed(1190, "µg", 47),
    listed(1178, "µg", 0.89),
    listed(1166, "mg", 0.457),
    listed(1101, "mg", 0.028),
    listed(1162, "mg", 0),
    listed(1253, "mg", 372),
    listed(1093, "mg", 142),
    listed(1079, "g", 0),
    listed(1258, "g", 3.126),
  ],
};
const foundationHummus: UsdaFood = {
  dataType: "Foundation",
  fdcId: 321358,
  description: "Hummus, commercial",
  foodNutrients: [ENERGY, listed(1106, "µg", 1), listed(1177, "µg", 36), listed(1185, "µg", 17.2), listed(1089, "mg", 2.41)],
};
const surveyMilk: UsdaFood = {
  dataType: "Survey (FNDDS)",
  fdcId: 2705385,
  description: "Milk, whole",
  foodNutrients: [ENERGY, listed(1087, "mg", 123), listed(1114, "µg", 1.1), listed(1098, "mg", 0.001), listed(1190, "µg", 0)],
};
const twizzlers: UsdaFood = {
  dataType: "SR Legacy",
  fdcId: 167563,
  description: "Candies, TWIZZLERS CHERRY BITES",
  foodNutrients: [ENERGY, listed(1104, "IU", 0), listed(1089, "mg", 0.55)],
};
const almondJoy: UsdaFood = {
  dataType: "SR Legacy",
  fdcId: 167562,
  description: "Candies, ALMOND JOY Candy Bar",
  foodNutrients: [ENERGY, listed(1104, "IU", 42), listed(1089, "mg", 1.27)],
};

describe("mapUsdaNutrients", () => {
  it("takes the micrograms of vitamins A and D, never the IU, and leaves out what foods already has", () => {
    expect(mapUsdaNutrients(srLegacyEgg)).toEqual({
      source: "usda_sr_legacy",
      source_ref: "171287",
      per_100: {
        vitamin_a_mcg: 160,
        vitamin_d_mcg: 2,
        folate_mcg: 47,
        vitamin_b12_mcg: 0.89,
        riboflavin_mg: 0.457,
        manganese_mg: 0.028,
        vitamin_c_mg: 0,
        cholesterol_mg: 372,
      },
    });
  });

  it("does not pass off total folate as DFE: folic acid counts for more", () => {
    expect(mapUsdaNutrients(foundationHummus)!.per_100).toEqual({ vitamin_a_mcg: 1, vitamin_k_mcg: 17.2, iron_mg: 2.41 });
  });

  it("maps a survey food, keeping listed zeros", () => {
    expect(mapUsdaNutrients(surveyMilk)).toEqual({
      source: "usda_survey",
      source_ref: "2705385",
      per_100: { calcium_mg: 123, vitamin_d_mcg: 1.1, copper_mg: 0.001, folate_mcg: 0 },
    });
  });

  it("knows vitamin A from IU only when it is zero, since the rest depends on the kind", () => {
    expect(mapUsdaNutrients(twizzlers)!.per_100).toEqual({ vitamin_a_mcg: 0, iron_mg: 0.55 });
    expect(mapUsdaNutrients(almondJoy)!.per_100).toEqual({ iron_mg: 1.27 });
  });

  it("converts between grams, milligrams and micrograms by the unit in the record", () => {
    const record = { ...surveyMilk, foodNutrients: [ENERGY, listed(1087, "g", 0.123), listed(1103, "mg", 0.0019), listed(1089, "ug", 500)] };
    expect(mapUsdaNutrients(record)!.per_100).toEqual({ calcium_mg: 123, selenium_mcg: 1.9, iron_mg: 0.5 });
  });

  it("leaves out a number in a unit that is no weight, or with no unit", () => {
    const record = { ...surveyMilk, foodNutrients: [ENERGY, listed(1114, "IU", 44), { nutrient: { id: 1087 }, amount: 123 }] };
    expect(mapUsdaNutrients(record)!.per_100).toEqual({});
  });

  it("leaves out missing and negative numbers", () => {
    const record = { ...surveyMilk, foodNutrients: [ENERGY, { nutrient: { id: 1087, unitName: "mg" }, amount: null }, listed(1089, "mg", -1)] };
    expect(mapUsdaNutrients(record)!.per_100).toEqual({});
  });

  it("leaves out the few numbers in the files that are plainly in the wrong unit", () => {
    const record: UsdaFood = {
      dataType: "SR Legacy",
      fdcId: 172294,
      description: "Toddler drink, MEAD JOHNSON, PurAmino Toddler Powder",
      foodNutrients: [ENERGY, listed(1098, "mg", 370), listed(1101, "mg", 124), listed(1162, "mg", 60)],
    };
    expect(mapUsdaNutrients(record)!.per_100).toEqual({ vitamin_c_mg: 60 });
  });

  it("skips what the food import skips", () => {
    expect(mapUsdaNutrients({ ...surveyMilk, foodNutrients: [listed(1087, "mg", 123)] })).toBeNull();
    expect(mapUsdaNutrients({ ...surveyMilk, dataType: "Branded" })).toBeNull();
  });
});
