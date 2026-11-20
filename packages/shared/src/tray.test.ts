import { describe, expect, it } from "vitest";

import {
  itemNutrients,
  mealSignature,
  trayItemFromFood,
  trayItemFromLogged,
  trayTotals,
  uniqueMeals,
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

describe("trayItemFromFood", () => {
  it("copies the food and marks database foods as database numbers", () => {
    const item = trayItemFromFood(egg, 100, "2 x 1 large", "k1");
    expect(item).toMatchObject({
      key: "k1",
      foodId: egg.id,
      name: "Egg",
      amount: 100,
      portionLabel: "2 x 1 large",
      numbersFrom: "database",
      per100: { kcal_per_100: 143, protein_g_per_100: 12.56, carbs_g_per_100: 0.72, fat_g_per_100: 9.51 },
    });
  });

  it("marks label and manual foods as label numbers", () => {
    expect(trayItemFromFood({ ...egg, source: "label" }, 50, "1 bar", "k").numbersFrom).toBe("label");
    expect(trayItemFromFood({ ...egg, source: "manual" }, 50, "1 bar", "k").numbersFrom).toBe("label");
  });
});

describe("trayItemFromLogged", () => {
  it("works the per-100 values back from what was logged", () => {
    const item = trayItemFromLogged(
      {
        food_id: egg.id,
        name: "Egg",
        detail: null,
        brand: null,
        amount: 50,
        basis_unit: "g",
        portion_label: "1 x 1 large",
        kcal: 71.5,
        protein_g: 6.3,
        carbs_g: 0.4,
        fat_g: 4.8,
        numbers_from: "database",
      },
      "k2",
    );
    expect(item.per100).toEqual({ kcal_per_100: 143, protein_g_per_100: 12.6, carbs_g_per_100: 0.8, fat_g_per_100: 9.6 });
    expect(itemNutrients(item)).toEqual({ kcal: 71.5, protein_g: 6.3, carbs_g: 0.4, fat_g: 4.8 });
  });
});

describe("trayTotals", () => {
  it("sums every item", () => {
    const a = trayItemFromFood(egg, 100, "2 x 1 large", "a");
    const b = trayItemFromFood(egg, 50, "1 x 1 large", "b");
    expect(trayTotals([a, b]).kcal).toBe(214.5);
  });
});

describe("uniqueMeals", () => {
  const item = (food_id: string | null, amount: number, name = "x") => ({ food_id, amount, name });

  it("keeps the newest of meals with the same foods and amounts, in any order", () => {
    const meals = [
      { id: "new", meal_items: [item("a", 100), item("b", 30)] },
      { id: "old", meal_items: [item("b", 30), item("a", 100)] },
      { id: "other", meal_items: [item("a", 150)] },
    ];
    expect(uniqueMeals(meals).map((m) => m.id)).toEqual(["new", "other"]);
  });

  it("uses the name for items with no food", () => {
    expect(mealSignature([item(null, 10, "Tacos")])).not.toBe(mealSignature([item(null, 10, "Pizza")]));
  });
});
