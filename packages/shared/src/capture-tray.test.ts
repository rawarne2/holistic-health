import { describe, expect, it } from "vitest";

import {
  answerQuestion,
  isGenericItem,
  mealItemRows,
  NOT_SURE,
  rememberEditedPortion,
  savedByCapture,
  trayItemFromCapture,
  trayItemFromFood,
  trayItemFromLogged,
  trayItemsFromCapture,
  withMatch,
  type CaptureResponse,
  type EnteredAs,
  type MatchCandidate,
  type MealItemDraft,
  type TrayItem,
} from "./index";
import { candidate } from "./test-fixtures";

const rule = { minScore: 0.6, minLead: 0.05 };

const eggs: MealItemDraft = {
  name: "Scrambled eggs",
  detail: null,
  brand: null,
  search_terms: ["egg scrambled"],
  quantity: 2,
  unit: "large",
  grams: 120,
  confidence: "high",
  packaged: false,
  estimate_per_100: { kcal: 149, protein_g: 10, carbs_g: 1.6, fat_g: 11 },
  question: null,
};

const milkQuestion = {
  text: "Which milk?",
  answers: [
    { label: "Whole", detail: "whole", search_terms: ["milk whole"] },
    { label: "2%", detail: "reduced fat 2%", search_terms: ["milk reduced fat 2%"] },
  ],
};
const milk: MealItemDraft = {
  ...eggs,
  name: "Milk",
  search_terms: ["milk"],
  quantity: 1,
  unit: "glass",
  grams: 244,
  estimate_per_100: { kcal: 55, protein_g: 3.3, carbs_g: 4.8, fat_g: 2.5 },
  question: milkQuestion,
};
const wholeMilk = candidate({ id: "milk-whole", name: "Milk", detail: "whole", kcal_per_100: 61, score: 0.7, portions: [{ label: "1 cup", amount: 244 }] });
const milk2 = candidate({ id: "milk-2", name: "Milk", detail: "reduced fat 2%", kcal_per_100: 50, score: 0.95, portions: [{ label: "1 cup", amount: 244 }] });

describe("trayItemFromCapture", () => {
  it("preselects a confident match, keeping your words and the capture", () => {
    const item = trayItemFromCapture(eggs, [candidate()], "k1", "cap-1", rule)!;
    expect(item).toMatchObject({
      key: "k1",
      foodId: "egg",
      name: "Scrambled eggs",
      amount: 122,
      portionLabel: "2 x 1 large",
      numbersFrom: "database",
      per100: { kcal_per_100: 149 },
    });
    expect(item.capture).toMatchObject({ captureId: "cap-1", matchedName: "Egg, whole, cooked, scrambled", answer: null, packaged: false });
    expect(item.capture!.candidates).toHaveLength(1);
  });

  it("keeps the AI's own numbers on the capture, or null when they are unusable", () => {
    expect(trayItemFromCapture(eggs, [candidate()], "k1", null, rule)!.capture!.estimate).toEqual({
      kcal_per_100: 149,
      protein_g_per_100: 10,
      carbs_g_per_100: 1.6,
      fat_g_per_100: 11,
    });
    const broken = { ...eggs, estimate_per_100: { kcal: -1, protein_g: 0, carbs_g: 0, fat_g: 0 } };
    expect(trayItemFromCapture(broken, [candidate()], "k1", null, rule)!.capture!.estimate).toBeNull();
  });

  it("shows an item as an estimate when no candidate is confident, keeping the candidates", () => {
    const item = trayItemFromCapture(eggs, [candidate({ score: 0.4 })], "k1", null, rule)!;
    expect(item).toMatchObject({ foodId: null, numbersFrom: "estimate", amount: 120, portionLabel: "2 large" });
    expect(item.capture).toMatchObject({ matchedName: null, captureId: null });
    expect(item.capture!.candidates.map((c) => c.id)).toEqual(["egg"]);
  });

  it("is null with no match and an unusable estimate", () => {
    const broken = { ...eggs, estimate_per_100: { kcal: -1, protein_g: 0, carbs_g: 0, fat_g: 0 } };
    expect(trayItemFromCapture(broken, [], "k1", null, rule)).toBeNull();
    expect(trayItemFromCapture(broken, [candidate()], "k1", null, rule)?.foodId).toBe("egg");
  });

  it("preselects the picked candidate even when the match rule would not", () => {
    const weak = candidate({ id: "weak", score: 0.3 });
    expect(trayItemFromCapture(eggs, [candidate(), weak], "k1", null, rule, "weak")!.foodId).toBe("weak");
  });

  it("uses the match rule when a null pick leaves no usable estimate, so the item is not lost", () => {
    const broken = { ...eggs, estimate_per_100: { kcal: -1, protein_g: 0, carbs_g: 0, fat_g: 0 } };
    expect(trayItemFromCapture(broken, [candidate()], "k1", null, rule, null)?.foodId).toBe("egg");
  });

  it("marks labels and manual foods as label numbers", () => {
    const mine = candidate({ id: "mine", source: "label", is_mine: true, score: 0.9 });
    expect(trayItemFromCapture(eggs, [mine], "k1", null, rule)!.numbersFrom).toBe("label");
  });
});

describe("trayItemsFromCapture", () => {
  const keys = () => {
    let n = 0;
    return () => `k${n++}`;
  };

  it("makes one tray item per meal item, with its own candidates", () => {
    const response: CaptureResponse = {
      draft: { kind: "meal", meal: { meal_type: "breakfast", items: [eggs, milk] }, workout: null, question: null },
      matches: [[candidate()], []],
      capture_id: "cap-1",
      picks: null,
      exercise_matches: [],
    };
    const items = trayItemsFromCapture(response, keys(), rule);
    expect(items.map((item) => [item.key, item.foodId, item.capture?.captureId])).toEqual([
      ["k0", "egg", "cap-1"],
      ["k1", null, "cap-1"],
    ]);
  });

  it("makes nothing from a workout or unclear draft", () => {
    const response: CaptureResponse = { draft: { kind: "unclear", meal: null, workout: null, question: "What was it?" }, matches: [], capture_id: null, picks: null, exercise_matches: [] };
    expect(trayItemsFromCapture(response, keys(), rule)).toEqual([]);
  });

  const scrambled = candidate({ id: "scrambled", score: 0.9 });
  const fried = candidate({ id: "fried", name: "Egg", detail: "whole, cooked, fried", kcal_per_100: 196, score: 0.99 });
  const withPicks = (picks: (string | null)[] | null | undefined): CaptureResponse => ({
    draft: { kind: "meal", meal: { meal_type: "breakfast", items: [eggs, milk] }, workout: null, question: null },
    matches: [[fried, scrambled], [milk2, wholeMilk]],
    capture_id: "cap-1",
    picks: picks as (string | null)[] | null,
    exercise_matches: [],
  });

  it("preselects each item's picked candidate, keeping the candidates in score order", () => {
    const items = trayItemsFromCapture(withPicks(["scrambled", "milk-whole"]), keys(), rule);
    expect(items.map((item) => item.foodId)).toEqual(["scrambled", "milk-whole"]);
    expect(items[0].capture!.candidates.map((c) => c.id)).toEqual(["fried", "scrambled"]);
    expect(items[0].capture!.matchedName).toBe("Egg, whole, cooked, scrambled");
  });

  it("shows an item as an estimate when its pick is null, even with a confident candidate", () => {
    const items = trayItemsFromCapture(withPicks([null, "milk-whole"]), keys(), rule);
    expect(items[0]).toMatchObject({ foodId: null, numbersFrom: "estimate" });
    expect(items[0].capture!.candidates).toHaveLength(2);
  });

  it("counts a missing pick, or a pick not among the item's candidates, as null", () => {
    const items = trayItemsFromCapture(withPicks(["milk-whole"]), keys(), rule);
    expect(items.map((item) => item.foodId)).toEqual([null, null]);
  });

  it.each([null, undefined])("falls back to the match rule when picks is %s", (picks) => {
    const items = trayItemsFromCapture(withPicks(picks), keys(), rule);
    expect(items.map((item) => item.foodId)).toEqual(["fried", "milk-2"]);
  });
});

describe("withMatch", () => {
  it("re-points an estimate at a food, keeping key, words and capture", () => {
    const estimate = trayItemFromCapture(eggs, [], "k1", "cap-1", rule)!;
    const matched = withMatch(estimate, candidate());
    expect(matched).toMatchObject({ key: "k1", foodId: "egg", name: "Scrambled eggs", portionLabel: "2 x 1 large", numbersFrom: "database" });
    expect(matched.capture).toMatchObject({ captureId: "cap-1", matchedName: "Egg, whole, cooked, scrambled" });
  });
});

describe("answerQuestion", () => {
  const start = () => trayItemFromCapture(milk, [wholeMilk], "k1", "cap-1", rule)!;

  it("swaps in the answer's confident match and adds its detail", () => {
    const answered = answerQuestion(start(), "2%", [milk2], rule);
    expect(answered).toMatchObject({ key: "k1", foodId: "milk-2", detail: "reduced fat 2%", amount: 244, portionLabel: "244 g" });
    expect(answered.capture).toMatchObject({ answer: "2%", matchedName: "Milk, reduced fat 2%" });
    expect(answered.capture!.candidates.map((c) => c.id)).toEqual(["milk-2"]);
  });

  it("becomes the AI's estimate, never the old food, when nothing confident comes back", () => {
    const answered = answerQuestion(start(), "2%", [], rule);
    expect(answered).toMatchObject({
      key: "k1",
      foodId: null,
      name: "Milk",
      detail: "reduced fat 2%",
      numbersFrom: "estimate",
      basisUnit: "g",
      amount: 244,
      portionLabel: "1 glass",
      per100: { kcal_per_100: 55 },
    });
    expect(answered.capture).toMatchObject({ answer: "2%", matchedName: null, captureId: "cap-1", question: milkQuestion });
  });

  const skimQuestion = { ...milkQuestion, answers: [...milkQuestion.answers, { label: "Skim", detail: "fat free skim", search_terms: ["milk fat free"] }] };
  const skimStart = () => trayItemFromCapture({ ...milk, question: skimQuestion }, [wholeMilk], "k1", "cap-1", rule)!;
  // A near tie the match rule will not settle: 0.03 apart, and the calories differ by more than 10%.
  const skim = candidate({ id: "milk-skim", name: "Milk", detail: "fat free (skim)", kcal_per_100: 34, score: 0.95, portions: [{ label: "1 cup", amount: 245 }] });
  const evaporated = candidate({ id: "milk-evap", name: "Milk", detail: "evaporated, fat free (skim)", kcal_per_100: 78, score: 0.92, portions: [] });

  it("takes the AI's pick among near-tied candidates", () => {
    const answered = answerQuestion(skimStart(), "Skim", [skim, evaporated], rule, { pick: "milk-skim" });
    expect(answered).toMatchObject({ foodId: "milk-skim", detail: "fat free skim", per100: { kcal_per_100: 34 }, amount: 244 });
    expect(answered.capture).toMatchObject({ answer: "Skim", matchedName: "Milk, fat free (skim)" });
    expect(answered.capture!.candidates.map((c) => c.id)).toEqual(["milk-skim", "milk-evap"]);
  });

  it("becomes an estimate, not whole milk, when the re-rank failed and the candidates are near-tied", () => {
    const answered = answerQuestion(skimStart(), "Skim", [skim, evaporated], rule);
    expect(answered).toMatchObject({ foodId: null, numbersFrom: "estimate", detail: "fat free skim", per100: { kcal_per_100: 55 } });
    expect(answered.capture!.candidates.map((c) => c.id)).toEqual(["milk-skim", "milk-evap"]);
  });

  it("becomes an estimate when the AI picks none, even with a confident candidate", () => {
    expect(answerQuestion(start(), "2%", [milk2], rule, { pick: null })).toMatchObject({ foodId: null, numbersFrom: "estimate" });
  });

  it("counts a pick that is not among the candidates as none", () => {
    expect(answerQuestion(start(), "2%", [milk2], rule, { pick: "elsewhere" })).toMatchObject({ foodId: null, numbersFrom: "estimate" });
  });

  it("uses the match rule when the item has no estimate to fall back on", () => {
    const { estimate: _, ...rest } = start().capture!;
    const noEstimate: TrayItem = { ...start(), capture: rest };
    expect(answerQuestion(noEstimate, "2%", [milk2], rule, { pick: null }).foodId).toBe("milk-2");
  });

  it("drops the old food but keeps its numbers as an estimate when there is nothing else", () => {
    const noEstimate: TrayItem = { ...start(), capture: { ...start().capture!, estimate: null } };
    const answered = answerQuestion(noEstimate, "2%", [], rule);
    expect(answered).toMatchObject({ foodId: null, numbersFrom: "estimate", detail: "reduced fat 2%", per100: { kcal_per_100: 61 } });
    expect(answered.capture!.matchedName).toBeNull();
  });

  it("records Not sure without changing the food", () => {
    const answered = answerQuestion(start(), NOT_SURE, [milk2], rule);
    expect(answered.foodId).toBe("milk-whole");
    expect(answered.capture!.answer).toBe(NOT_SURE);
  });

  it("ignores an answer the question does not have", () => {
    const item = start();
    expect(answerQuestion(item, "Oat", [milk2], rule)).toBe(item);
  });
});

describe("rememberEditedPortion", () => {
  /** The item after the portion sheet saves it: same key and capture, new amount and label. */
  const edited = (item: TrayItem, food: MatchCandidate, amount: number, label: string, enteredAs: EnteredAs = "as_sold"): TrayItem => ({
    ...trayItemFromFood(food, amount, label, item.key, enteredAs),
    name: item.name,
    detail: item.detail,
    capture: item.capture,
  });

  it("keeps an edited weight when a question is answered later", () => {
    const start = trayItemFromCapture(milk, [wholeMilk], "k1", "cap-1", rule)!;
    const bigger = rememberEditedPortion(edited(start, wholeMilk, 300, "300 g"));
    expect(bigger.capture).toMatchObject({ grams: 300, question: milkQuestion, answer: null, captureId: "cap-1" });
    const answered = answerQuestion(bigger, "2%", [milk2], rule);
    expect(answered).toMatchObject({ foodId: "milk-2", amount: 300, portionLabel: "300 g" });
  });

  it("keeps an edited weight when an answer turns the item into an estimate", () => {
    const start = trayItemFromCapture(milk, [wholeMilk], "k1", "cap-1", rule)!;
    const bigger = rememberEditedPortion(edited(start, wholeMilk, 300, "300 g"));
    expect(answerQuestion(bigger, "2%", [], rule)).toMatchObject({ foodId: null, amount: 300, portionLabel: "300 g", per100: { kcal_per_100: 55 } });
  });

  it("keeps the edited weight, not the portion count, when the match changes", () => {
    const start = trayItemFromCapture(eggs, [candidate()], "k1", null, rule)!;
    const three = rememberEditedPortion(edited(start, candidate(), 183, "3 x 1 large"));
    const heavier = candidate({ id: "egg-2", portions: [{ label: "1 large", amount: 70 }] });
    expect(withMatch(three, heavier)).toMatchObject({ foodId: "egg-2", amount: 183, portionLabel: "183 g" });
  });

  const dryPasta = candidate({ id: "pasta", name: "Pasta", detail: "dry, enriched", kcal_per_100: 371, portions: [] });
  const cookedPasta = candidate({ id: "pasta-cooked", name: "Spaghetti", detail: "cooked", kcal_per_100: 158, portions: [] });
  const spaghetti: MealItemDraft = { ...eggs, name: "Spaghetti", quantity: 1, unit: "cup", grams: 140, question: null };

  it("keeps a cooked-mode edit's cooked weight, not its dry amount", () => {
    const start = trayItemFromCapture(spaghetti, [dryPasta], "k1", null, rule)!;
    expect(start).toMatchObject({ enteredAs: "cooked", amount: 62.2 });
    // Edited to 2 cups cooked: 280 g cooked, logged as 124.4 g dry.
    const twoCups = rememberEditedPortion(edited(start, dryPasta, 124.4, "2 cups cooked (124 g dry)", "cooked"));
    expect(twoCups.capture).toMatchObject({ grams: 280 });
    expect(withMatch(twoCups, cookedPasta)).toMatchObject({ foodId: "pasta-cooked", amount: 280, portionLabel: "280 g" });
    expect(withMatch(twoCups, { ...dryPasta, id: "pasta-2" })).toMatchObject({ amount: 124.4, portionLabel: "280 g cooked (124 g dry)", enteredAs: "cooked" });
  });

  it("reads a cooked weight typed in grams, and a dry-mode amount, as the weight eaten cooked", () => {
    const start = trayItemFromCapture(spaghetti, [dryPasta], "k1", null, rule)!;
    const typed = rememberEditedPortion(edited(start, dryPasta, 88.9, "200 g cooked (89 g dry)", "cooked"));
    expect(typed.capture!.grams).toBe(200);
    const dry = rememberEditedPortion(edited(start, dryPasta, 56, "56 g", "as_sold"));
    expect(dry.capture!.grams).toBe(126);
  });

  it("returns an item from no capture unchanged", () => {
    const plain = trayItemFromFood(candidate(), 61, "1 x 1 large", "k1");
    expect(rememberEditedPortion(plain)).toBe(plain);
  });
});

describe("isGenericItem and is_generic", () => {
  const withQuestion = () => trayItemFromCapture(milk, [wholeMilk], "k1", null, rule)!;

  it("is generic while a question is unanswered or answered Not sure", () => {
    expect(isGenericItem(withQuestion())).toBe(true);
    expect(isGenericItem(answerQuestion(withQuestion(), NOT_SURE, [], rule))).toBe(true);
    expect(isGenericItem(answerQuestion(withQuestion(), "Whole", [], rule))).toBe(false);
    expect(isGenericItem(trayItemFromCapture(eggs, [candidate()], "k2", null, rule)!)).toBe(false);
  });

  it("is stored with the meal item and read back when re-logged", () => {
    const [row] = mealItemRows([withQuestion()]);
    expect(row.is_generic).toBe(true);
    const again = trayItemFromLogged({ ...row, is_generic: true }, "k9");
    expect(isGenericItem(again)).toBe(true);
    expect(isGenericItem(trayItemFromLogged({ ...row, is_generic: false }, "k9"))).toBe(false);
  });
});

describe("savedByCapture", () => {
  it("groups logged rows by capture, leaving out items from no capture", () => {
    const a = trayItemFromCapture(eggs, [candidate()], "k1", "cap-1", rule)!;
    const b = trayItemFromCapture(milk, [wholeMilk], "k2", "cap-1", rule)!;
    const c = trayItemFromCapture(eggs, [], "k3", "cap-2", rule)!;
    const d = trayItemFromCapture(eggs, [], "k4", null, rule)!;
    const groups = savedByCapture([a, b, c, d]);
    expect(groups.map((group) => [group.captureId, group.rows.map((row) => row.name)])).toEqual([
      ["cap-1", ["Scrambled eggs", "Milk"]],
      ["cap-2", ["Scrambled eggs"]],
    ]);
  });
});
