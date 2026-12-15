import { describe, expect, it } from "vitest";

import {
  emptyTray,
  estimateTrayItem,
  isGenericItem,
  itemNutrients,
  mealItemRows,
  mealSignature,
  NOT_SURE,
  parsePortionLabel,
  resolvedEatenAt,
  resolvedMealType,
  trayItemFromFood,
  trayItemFromLogged,
  trayReducer,
  trayTotals,
  uniqueMeals,
  withEditedNumbers,
  withEditedText,
  withMatch,
  nutrientsFor,
  per100FromPortion,
  type CaptureInfo,
  type Food,
  type LoggedItem,
  type MealItemDraft,
  type TrayItem,
} from "./index";
import { candidate } from "./test-fixtures";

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

  const logged = (amount: number, nutrients: { kcal: number; protein_g: number; carbs_g: number; fat_g: number }) => ({
    food_id: null,
    name: "Thing",
    detail: null,
    brand: null,
    amount,
    basis_unit: "g" as const,
    portion_label: null,
    ...nutrients,
    numbers_from: "label" as const,
  });

  it.each([
    ["a large amount with few carbs", logged(500, { kcal: 100, protein_g: 20, carbs_g: 3.6, fat_g: 10 })],
    ["a mid amount with a tiny calorie count", logged(250, { kcal: 0.4, protein_g: 0.1, carbs_g: 0.1, fat_g: 0.1 })],
    ["a one-gram amount with tiny values", logged(1, { kcal: 0.5, protein_g: 0.1, carbs_g: 0.2, fat_g: 0.3 })],
  ])("gives back exactly the logged numbers for %s", (_label, item) => {
    const { kcal, protein_g, carbs_g, fat_g } = item;
    expect(itemNutrients(trayItemFromLogged(item, "k"))).toEqual({ kcal, protein_g, carbs_g, fat_g });
  });

  it("throws when the logged amount is not above 0", () => {
    expect(() => trayItemFromLogged(logged(0, { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }), "k")).toThrow(
      /amount/,
    );
  });
});

describe("estimateTrayItem", () => {
  const draftItem = (overrides: Partial<MealItemDraft> = {}): MealItemDraft => ({
    name: "Popcorn",
    detail: "air-popped",
    brand: null,
    search_terms: ["popcorn air-popped"],
    quantity: 3,
    unit: "cups",
    grams: 24,
    confidence: "medium",
    packaged: false,
    estimate_per_100: { kcal: 387.5, protein_g: 12.9, carbs_g: 77.5, fat_g: 4.5 },
    question: null,
    ...overrides,
  });

  it("turns a recognised item into an estimate at the eaten weight", () => {
    expect(estimateTrayItem(draftItem(), "k")).toEqual({
      key: "k",
      foodId: null,
      name: "Popcorn",
      detail: "air-popped",
      brand: null,
      basisUnit: "g",
      per100: { kcal_per_100: 387.5, protein_g_per_100: 12.9, carbs_g_per_100: 77.5, fat_g_per_100: 4.5 },
      amount: 24,
      portionLabel: "3 cups",
      numbersFrom: "estimate",
    });
  });

  it("uses a nominal 100 g when the weight is unknown, zero or not a number", () => {
    for (const grams of [null, 0, -5, Number.NaN]) {
      expect(estimateTrayItem(draftItem({ grams }), "k")!.amount).toBe(100);
    }
  });

  it("builds a readable portion label", () => {
    const label = (overrides: Partial<MealItemDraft>) => estimateTrayItem(draftItem(overrides), "k")!.portionLabel;
    expect(label({ quantity: 1, unit: "cup" })).toBe("1 cup");
    expect(label({ quantity: 0.5, unit: "  bowl " })).toBe("0.5 bowl");
    expect(label({ quantity: 1 / 3, unit: "slice" })).toBe("0.33 slice");
    expect(label({ quantity: 2, unit: "" })).toBe("2");
    expect(label({ quantity: 0, unit: "handful" })).toBe("handful");
    expect(label({ quantity: 0, unit: " ", grams: 24 })).toBe("24 g");
  });

  it("is null for an estimate with negative or non-finite numbers", () => {
    expect(estimateTrayItem(draftItem({ estimate_per_100: { kcal: -1, protein_g: 0, carbs_g: 0, fat_g: 0 } }), "k")).toBeNull();
    expect(estimateTrayItem(draftItem({ estimate_per_100: { kcal: 1, protein_g: Number.NaN, carbs_g: 0, fat_g: 0 } }), "k")).toBeNull();
  });
});

describe("mealItemRows", () => {
  it("returns the rows save_meal expects, with the computed numbers", () => {
    const a = trayItemFromFood(egg, 100, "2 x 1 large", "a");
    const b = { ...trayItemFromFood({ ...egg, source: "label" }, 50, "1 x 1 large", "b"), foodId: null, brand: "Farm" };
    expect(mealItemRows([a, b])).toEqual([
      {
        food_id: egg.id,
        name: "Egg",
        detail: "whole, raw, fresh",
        brand: null,
        amount: 100,
        basis_unit: "g",
        portion_label: "2 x 1 large",
        kcal: 143,
        protein_g: 12.6,
        carbs_g: 0.7,
        fat_g: 9.5,
        numbers_from: "database",
        entered_as: "as_sold",
        cooked_kind: null,
        is_generic: false,
      },
      {
        food_id: null,
        name: "Egg",
        detail: "whole, raw, fresh",
        brand: "Farm",
        amount: 50,
        basis_unit: "g",
        portion_label: "1 x 1 large",
        kcal: 71.5,
        protein_g: 6.3,
        carbs_g: 0.4,
        fat_g: 4.8,
        numbers_from: "label",
        entered_as: "as_sold",
        cooked_kind: null,
        is_generic: false,
      },
    ]);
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

describe("replace action", () => {
  const a = trayItemFromFood(egg, 50, "1 large", "a");
  const b = trayItemFromFood(egg, 100, "2 x 1 large", "b");
  const scanned = trayItemFromFood({ ...egg, id: "scanned", name: "Zzq Crunch", detail: "protein bar", source: "label" }, 30, "30 g", "new");
  const capture: CaptureInfo = {
    captureId: "cap-1",
    quantity: 1,
    unit: "bar",
    grams: 60,
    packaged: true,
    question: null,
    answer: null,
    candidates: [],
    matchedName: null,
    estimate: null,
  };

  it("puts the new item where the old one was, under the old key", () => {
    const state = trayReducer({ ...emptyTray, items: [a, b] }, { type: "replace", key: "a", item: scanned });
    expect(state.items.map((item) => [item.key, item.amount])).toEqual([["a", 30], ["b", 100]]);
  });

  it("adds the item when the old one is gone", () => {
    const state = trayReducer({ ...emptyTray, items: [b] }, { type: "replace", key: "a", item: scanned });
    expect(state.items.map((item) => item.key)).toEqual(["b", "new"]);
  });

  const flavour = {
    text: "Which flavour?",
    answers: [
      { label: "Peanut", detail: "peanut", search_terms: ["protein bar peanut"] },
      { label: "Chocolate", detail: "chocolate", search_terms: ["protein bar chocolate"] },
    ],
  };
  const estimate: TrayItem = { ...a, foodId: null, numbersFrom: "estimate", capture: { ...capture, question: flavour } };
  const replace = (items: TrayItem[]) => trayReducer({ ...emptyTray, items }, { type: "replace", key: "a", item: scanned }).items;

  it("keeps the old item's capture, matched to the scanned food, and the scanned food's own numbers", () => {
    const [item] = replace([estimate]);
    expect(item.capture).toMatchObject({ captureId: "cap-1", packaged: true, matchedName: "Zzq Crunch, protein bar" });
    expect(item).toMatchObject({
      key: "a",
      foodId: "scanned",
      amount: 30,
      portionLabel: "30 g",
      numbersFrom: "label",
      per100: scanned.per100,
    });
  });

  it("drops the question, so the exact food is not generic and cannot be re-matched away", () => {
    const [item] = replace([{ ...estimate, capture: { ...estimate.capture!, answer: NOT_SURE } }]);
    expect(item.capture).toMatchObject({ question: null, answer: null });
    expect(isGenericItem(item)).toBe(false);
  });

  it("makes the scanned portion the one a later Change match portions from", () => {
    const [item] = replace([estimate]);
    expect(item.capture).toMatchObject({ quantity: 30, unit: "g", grams: 30 });
    expect(withMatch(item, candidate())).toMatchObject({ foodId: "egg", amount: 30, portionLabel: "30 g" });
  });
});

describe("trayReducer detach", () => {
  it("stops editing but keeps the items, time, and label", () => {
    const editing = {
      items: [trayItemFromFood(egg, 100, "2 x 1 large", "a")],
      eatenAt: "2026-11-20T08:00:00.000Z",
      mealType: "snack" as const,
      editingMealId: "m1",
    };
    expect(trayReducer(editing, { type: "detach" })).toEqual({ ...editing, editingMealId: null });
  });
});

describe("trayReducer restore", () => {
  it("returns the given state", () => {
    const saved = {
      items: [trayItemFromFood(egg, 100, "2 x 1 large", "a")],
      eatenAt: "2026-11-20T08:00:00.000Z",
      mealType: "snack" as const,
      editingMealId: "m1",
    };
    expect(trayReducer(emptyTray, { type: "restore", state: saved })).toEqual(saved);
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

  it("moves the guess when setEatenAt dates the tray to another time (adding to a past day)", () => {
    let state = trayReducer(emptyTray, { type: "setEatenAt", eatenAt: new Date(2026, 10, 18, 19, 15).toISOString() });
    expect(resolvedMealType(state, now)).toBe("dinner");
    state = trayReducer(state, { type: "setEatenAt", eatenAt: new Date(2026, 10, 18, 7, 0).toISOString() });
    expect(resolvedMealType(state, now)).toBe("breakfast");
  });
});

describe("parsePortionLabel", () => {
  it("splits a quantity from the portion name", () => {
    expect(parsePortionLabel("2 x 1 large")).toEqual({ quantity: 2, portion: "1 large" });
    expect(parsePortionLabel("0.5 x cup, chopped")).toEqual({ quantity: 0.5, portion: "cup, chopped" });
  });

  it("returns null for labels that are not a count of a portion", () => {
    expect(parsePortionLabel("100 g")).toBeNull();
    expect(parsePortionLabel("x 1 large")).toBeNull();
    expect(parsePortionLabel("0 x 1 large")).toBeNull();
    expect(parsePortionLabel("")).toBeNull();
  });
});

const eggCapture: CaptureInfo = {
  captureId: "cap-2",
  quantity: 2,
  unit: "large",
  grams: 122,
  packaged: false,
  question: null,
  answer: null,
  candidates: [],
  matchedName: null,
  estimate: null,
};

describe("withEditedText", () => {
  const apple = estimateTrayItem(
    {
      name: "Apple",
      detail: "raw",
      brand: null,
      search_terms: ["apple raw"],
      quantity: 1,
      unit: "medium",
      grams: 180,
      confidence: "high",
      packaged: false,
      estimate_per_100: { kcal: 52, protein_g: 0.3, carbs_g: 14, fat_g: 0.2 },
      question: null,
    },
    "k1",
  )!;
  const matched: TrayItem = {
    ...trayItemFromFood(egg, 61, "1 x 1 large", "k2"),
    capture: { ...eggCapture, matchedName: "Egg, whole, raw, fresh" },
  };

  it("trims the new name and detail and keeps everything else", () => {
    expect(withEditedText(apple, { name: "  Green apple ", detail: " sliced  " })).toEqual({ ...apple, name: "Green apple", detail: "sliced" });
  });

  it("keeps the old name when the new one is blank, and clears a blank detail", () => {
    expect(withEditedText(apple, { name: "   ", detail: "  " })).toEqual({ ...apple, detail: null });
  });

  it("leaves where the numbers came from alone", () => {
    const edited = withEditedText(matched, { name: "Eggs", detail: "from the farm" });
    expect(edited).toMatchObject({ foodId: egg.id, numbersFrom: "database", name: "Eggs", detail: "from the farm" });
    expect(edited.capture?.matchedName).toBe("Egg, whole, raw, fresh");
  });
});

describe("per100FromPortion", () => {
  it("works the portion's numbers back to per 100 of the basis unit", () => {
    expect(per100FromPortion({ kcal: 300, protein_g: 10, carbs_g: 40, fat_g: 12.5 }, 250)).toEqual({
      kcal_per_100: 120,
      protein_g_per_100: 4,
      carbs_g_per_100: 16,
      fat_g_per_100: 5,
    });
  });

  it("keeps 4 decimals, so the portion's numbers come back the same", () => {
    const per100 = per100FromPortion({ kcal: 100, protein_g: 1, carbs_g: 2, fat_g: 3 }, 30)!;
    expect(per100.kcal_per_100).toBe(333.3333);
    expect(nutrientsFor(per100, 30)).toEqual({ kcal: 100, protein_g: 1, carbs_g: 2, fat_g: 3 });
  });

  it("returns null for an amount that is not above 0 or numbers that are negative or not finite", () => {
    const numbers = { kcal: 100, protein_g: 1, carbs_g: 2, fat_g: 3 };
    expect(per100FromPortion(numbers, 0)).toBeNull();
    expect(per100FromPortion(numbers, Number.NaN)).toBeNull();
    expect(per100FromPortion({ ...numbers, fat_g: -1 }, 30)).toBeNull();
    expect(per100FromPortion({ ...numbers, kcal: Number.POSITIVE_INFINITY }, 30)).toBeNull();
    expect(per100FromPortion({ ...numbers, protein_g: Number.NaN }, 30)).toBeNull();
  });
});

describe("withEditedNumbers", () => {
  const eggs: TrayItem = {
    ...trayItemFromFood(egg, 122, "2 x 1 large", "k3"),
    capture: { ...eggCapture, matchedName: "Egg, whole, raw, fresh" },
  };

  it("stores the portion's numbers per 100 and makes them yours: no database food, an estimate", () => {
    const edited = withEditedNumbers(eggs, { kcal: 244, protein_g: 12.2, carbs_g: 0, fat_g: 18.3 });
    expect(edited).toMatchObject({
      key: "k3",
      foodId: null,
      numbersFrom: "estimate",
      amount: 122,
      portionLabel: "2 x 1 large",
      per100: { kcal_per_100: 200, protein_g_per_100: 10, carbs_g_per_100: 0, fat_g_per_100: 15 },
    });
    expect(itemNutrients(edited)).toEqual({ kcal: 244, protein_g: 12.2, carbs_g: 0, fat_g: 18.3 });
  });

  it("keeps the capture but no longer claims its database food", () => {
    const edited = withEditedNumbers(eggs, { kcal: 244, protein_g: 12.2, carbs_g: 0, fat_g: 18.3 });
    expect(edited.capture).toEqual({ ...eggCapture, matchedName: null });
  });

  it("does not add a capture to an item from none", () => {
    const plain = trayItemFromFood(egg, 61, "1 x 1 large", "k4");
    const edited = withEditedNumbers(plain, { kcal: 100, protein_g: 6, carbs_g: 1, fat_g: 7 });
    expect(edited).not.toHaveProperty("capture");
    expect(edited.numbersFrom).toBe("estimate");
  });

  it("never works kcal out from the macros", () => {
    const edited = withEditedNumbers(eggs, { kcal: 0, protein_g: 12.2, carbs_g: 0, fat_g: 18.3 });
    expect(edited.per100.kcal_per_100).toBe(0);
  });

  it("returns the item unchanged for numbers it cannot use", () => {
    expect(withEditedNumbers(eggs, { kcal: -1, protein_g: 12, carbs_g: 0, fat_g: 18 })).toBe(eggs);
    expect(withEditedNumbers({ ...eggs, amount: 0 }, { kcal: 1, protein_g: 1, carbs_g: 0, fat_g: 1 })).toMatchObject({ amount: 0, foodId: egg.id });
  });
});

describe("cooked items", () => {
  const penne: Food = { ...egg, id: "p", name: "Penne", detail: null, kcal_per_100: 350, cooked_kind: null };

  it("resolves the food's kind and records how the amount was entered", () => {
    const item = trayItemFromFood(penne, 62.2, "1 cup cooked (62 g dry)", "k", "cooked");
    expect(item.cookedKind).toBe("pasta");
    expect(item.enteredAs).toBe("cooked");
  });

  it("defaults to as sold, and never cooked for a food with no kind", () => {
    expect(trayItemFromFood(penne, 56, "1 x 2 oz", "k").enteredAs).toBe("as_sold");
    const eggItem = trayItemFromFood(egg, 50, "1 large", "k", "cooked");
    expect(eggItem.cookedKind).toBeNull();
    expect(eggItem.enteredAs).toBe("as_sold");
  });

  it("follows a stored none", () => {
    expect(trayItemFromFood({ ...penne, cooked_kind: "none" }, 56, "56 g", "k").cookedKind).toBeNull();
  });

  it("round-trips through save_meal rows and back", () => {
    const item = trayItemFromFood(penne, 62.2, "1 cup cooked (62 g dry)", "k", "cooked");
    const [row] = mealItemRows([item]);
    expect(row).toMatchObject({ entered_as: "cooked", cooked_kind: "pasta", amount: 62.2 });
    const back = trayItemFromLogged(row as LoggedItem, "k2");
    expect(back).toMatchObject({ enteredAs: "cooked", cookedKind: "pasta", portionLabel: "1 cup cooked (62 g dry)" });
  });

  it("reads items logged before slice 4 as as-sold with no kind", () => {
    const old: LoggedItem = {
      food_id: null, name: "Toast", detail: null, brand: null, amount: 30, basis_unit: "g",
      portion_label: "1 slice", kcal: 80, protein_g: 3, carbs_g: 14, fat_g: 1, numbers_from: "database",
    };
    expect(trayItemFromLogged(old, "k")).toMatchObject({ enteredAs: "as_sold", cookedKind: null });
  });
});
