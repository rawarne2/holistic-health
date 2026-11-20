import { describe, expect, it } from "vitest";

import {
  emptyTray,
  itemNutrients,
  mealSignature,
  resolvedEatenAt,
  resolvedMealType,
  trayItemFromFood,
  trayItemFromLogged,
  trayReducer,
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

describe("trayReducer", () => {
  const a = trayItemFromFood(egg, 100, "2 x 1 large", "a");
  const b = trayItemFromFood(egg, 50, "1 x 1 large", "b");

  it("adds, updates, and removes items", () => {
    let state = trayReducer(emptyTray, { type: "add", items: [a, b] });
    expect(state.items.map((i) => i.key)).toEqual(["a", "b"]);
    state = trayReducer(state, { type: "update", item: { ...a, amount: 150 } });
    expect(state.items[0].amount).toBe(150);
    state = trayReducer(state, { type: "remove", key: "a" });
    expect(state.items.map((i) => i.key)).toEqual(["b"]);
  });

  it("sets time and label, and clear empties everything", () => {
    let state = trayReducer(emptyTray, { type: "add", items: [a] });
    state = trayReducer(state, { type: "setEatenAt", eatenAt: "2026-11-20T08:00:00.000Z" });
    state = trayReducer(state, { type: "setMealType", mealType: "snack" });
    expect(state).toMatchObject({ eatenAt: "2026-11-20T08:00:00.000Z", mealType: "snack" });
    expect(trayReducer(state, { type: "clear" })).toEqual(emptyTray);
  });

  it("starts editing a logged meal with its own time and label", () => {
    const state = trayReducer(trayReducer(emptyTray, { type: "add", items: [b] }), {
      type: "edit",
      mealId: "m1",
      eatenAt: "2026-11-20T07:30:00.000Z",
      mealType: "breakfast",
      items: [a],
    });
    expect(state).toEqual({
      items: [a],
      eatenAt: "2026-11-20T07:30:00.000Z",
      mealType: "breakfast",
      editingMealId: "m1",
    });
  });
});

describe("resolvedEatenAt and resolvedMealType", () => {
  const now = new Date(2026, 10, 20, 12, 30);

  it("uses now and guesses the label when nothing was chosen", () => {
    expect(resolvedEatenAt(emptyTray, now)).toEqual(now);
    expect(resolvedMealType(emptyTray, now)).toBe("lunch");
  });

  it("guesses the label from a chosen time", () => {
    const state = { ...emptyTray, eatenAt: new Date(2026, 10, 20, 8, 0).toISOString() };
    expect(resolvedMealType(state, now)).toBe("breakfast");
  });

  it("keeps a label you chose", () => {
    expect(resolvedMealType({ ...emptyTray, mealType: "snack" }, now)).toBe("snack");
  });
});
