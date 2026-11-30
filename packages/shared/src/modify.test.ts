import { describe, expect, it } from "vitest";

import {
  applyModifiedItem,
  itemNutrients,
  modifyItemRequest,
  ModifyItemRequestSchema,
  ModifyItemResponseSchema,
  savedByCapture,
  trayItemFromCapture,
  trayItemFromFood,
  type MealItemDraft,
  type ModifyItemResponse,
  type TrayItem,
} from "./index";
import { candidate } from "./test-fixtures";

const oatmeal: MealItemDraft = {
  name: "Oatmeal",
  detail: null,
  brand: null,
  search_terms: ["oatmeal cooked"],
  quantity: 1,
  unit: "bowl",
  grams: 240,
  confidence: "medium",
  packaged: false,
  estimate_per_100: { kcal: 70, protein_g: 2.5, carbs_g: 12, fat_g: 1.5 },
  question: { text: "Made with?", answers: [{ label: "Water", detail: "with water", search_terms: ["oatmeal water"] }, { label: "Milk", detail: "with milk", search_terms: ["oatmeal milk"] }] },
};
const revised: MealItemDraft = {
  ...oatmeal,
  detail: "made with whole milk",
  search_terms: ["oatmeal cooked with whole milk", "oatmeal cooked"],
  quantity: 1,
  unit: "large bowl",
  grams: 360,
  estimate_per_100: { kcal: 110, protein_g: 4.5, carbs_g: 14, fat_g: 4 },
  question: null,
};
const withMilk = candidate({ id: "oats-milk", name: "Oatmeal", detail: "cooked with milk", kcal_per_100: 105, score: 0.9, portions: [{ label: "1 cup", amount: 234 }] });
const plainOats = candidate({ id: "oats-water", name: "Oatmeal", detail: "cooked with water", kcal_per_100: 71, score: 0.85, portions: [] });

const captured = trayItemFromCapture(oatmeal, [], "k1", "cap-1")!;

const response = (overrides: Partial<ModifyItemResponse> = {}): ModifyItemResponse => ({
  draft: revised,
  candidates: [withMilk, plainOats],
  pick: "oats-milk",
  reranked: true,
  ...overrides,
});

describe("ModifyItemRequestSchema", () => {
  const body = {
    name: "Oatmeal",
    detail: null,
    brand: null,
    quantity: 1,
    unit: "bowl",
    grams: 240,
    kcal: 168,
    protein_g: 6,
    carbs_g: 28.8,
    fat_g: 3.6,
    instruction: "it was a large bowl, made with whole milk",
  };

  it("accepts the item as you see it and a change to make", () => {
    expect(ModifyItemRequestSchema.parse(body)).toEqual(body);
  });

  it("needs an instruction of 1 to 500 characters, and numbers that are not negative", () => {
    expect(ModifyItemRequestSchema.safeParse({ ...body, instruction: "   " }).success).toBe(false);
    expect(ModifyItemRequestSchema.safeParse({ ...body, instruction: "x".repeat(501) }).success).toBe(false);
    expect(ModifyItemRequestSchema.safeParse({ ...body, kcal: -1 }).success).toBe(false);
    expect(ModifyItemRequestSchema.safeParse({ ...body, name: "" }).success).toBe(false);
  });
});

describe("ModifyItemResponseSchema", () => {
  it("is a revised draft plus a re-match's candidates and pick", () => {
    expect(ModifyItemResponseSchema.parse(response())).toEqual(response());
  });
});

describe("modifyItemRequest", () => {
  it("sends the item as you see it: its words, its portion, the numbers for that portion, and the change", () => {
    expect(modifyItemRequest(captured, "  it was a large bowl, made with whole milk ")).toEqual({
      name: "Oatmeal",
      detail: null,
      brand: null,
      quantity: 1,
      unit: "bowl",
      grams: 240,
      ...itemNutrients(captured),
      instruction: "it was a large bowl, made with whole milk",
    });
  });

  it("splits the portion label into a count and the rest", () => {
    const egg = candidate();
    expect(modifyItemRequest(trayItemFromFood(egg, 122, "2 x 1 large", "k"), "x")).toMatchObject({ quantity: 2, unit: "x 1 large", grams: 122 });
    expect(modifyItemRequest(trayItemFromFood(egg, 150, "150 g", "k"), "x")).toMatchObject({ quantity: 150, unit: "g", grams: 150 });
    expect(modifyItemRequest(trayItemFromFood(egg, 80, "bowl", "k"), "x")).toMatchObject({ quantity: 1, unit: "bowl", grams: 80 });
  });

  it("gives the eaten (cooked) weight of a food that cooks", () => {
    const penne = candidate({ id: "p", name: "Penne", detail: null, kcal_per_100: 350, cooked_kind: "pasta" });
    const item = trayItemFromFood(penne, 50, "120 g cooked (50 g dry)", "k", "cooked");
    expect(modifyItemRequest(item, "x").grams).toBeGreaterThan(100);
  });

  it("fits what it sends to the request's limits", () => {
    const long: TrayItem = { ...captured, name: "N".repeat(300), detail: "D".repeat(600), portionLabel: `1 ${"u".repeat(200)}` };
    expect(ModifyItemRequestSchema.safeParse(modifyItemRequest(long, "x")).success).toBe(true);
  });
});

describe("applyModifiedItem", () => {
  it("matches the AI's pick, portioned from the revised portion, in the revised words, under the same key and capture", () => {
    const applied = applyModifiedItem(captured, response())!;
    expect(applied).toMatchObject({
      key: "k1",
      foodId: "oats-milk",
      name: "Oatmeal",
      detail: "made with whole milk",
      numbersFrom: "database",
      amount: 360,
    });
    expect(applied.capture).toMatchObject({
      captureId: "cap-1",
      quantity: 1,
      unit: "large bowl",
      grams: 360,
      candidates: [withMilk, plainOats],
      matchedName: "Oatmeal, cooked with milk",
      question: null,
      answer: null,
    });
  });

  it("drops a question the revised draft carries, and the item's old one", () => {
    const applied = applyModifiedItem(captured, response({ draft: { ...revised, question: oatmeal.question } }))!;
    expect(applied.capture?.question).toBeNull();
  });

  it("estimates from the revised numbers at the revised weight when the AI picks none", () => {
    const applied = applyModifiedItem(captured, response({ pick: null }))!;
    expect(applied).toMatchObject({ key: "k1", foodId: null, numbersFrom: "estimate", amount: 360 });
    expect(itemNutrients(applied).kcal).toBe(396);
    expect(applied.capture).toMatchObject({ captureId: "cap-1", matchedName: null, candidates: [withMilk, plainOats] });
  });

  it("lets the match rule decide when the re-rank failed", () => {
    expect(applyModifiedItem(captured, response({ pick: null, reranked: false }))?.foodId).toBe("oats-milk");
    const unsure = response({ candidates: [{ ...withMilk, score: 0.5 }], pick: null, reranked: false });
    expect(applyModifiedItem(captured, unsure)).toMatchObject({ foodId: null, numbersFrom: "estimate" });
  });

  it("gives an item from no capture capture info without an id, so it is still saved to no capture", () => {
    const plain = trayItemFromFood(candidate(), 61, "1 x 1 large", "k2");
    const applied = applyModifiedItem(plain, response())!;
    expect(applied).toMatchObject({ key: "k2", foodId: "oats-milk" });
    expect(applied.capture?.captureId).toBeNull();
    expect(savedByCapture([applied])).toEqual([]);
  });

  it("returns null when there is neither a food nor a usable estimate", () => {
    const unusable = response({ draft: { ...revised, estimate_per_100: { ...revised.estimate_per_100, kcal: -5 } }, candidates: [], pick: null, reranked: false });
    expect(applyModifiedItem(captured, unusable)).toBeNull();
  });
});
