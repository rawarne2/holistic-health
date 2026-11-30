import { describe, expect, it, vi } from "vitest";

import { chooseMatch, groupMatchRows, matchFoodsVia, portionForCapture, RematchRequestSchema, RematchResponseSchema, type MatchRow } from "./index";
import { candidate } from "./test-fixtures";

describe("groupMatchRows", () => {
  it("groups rows by item, best rank first, without the row fields", () => {
    const row = (item_index: number, rank: number, id: string): MatchRow => ({ ...candidate({ id }), item_index, rank });
    const groups = groupMatchRows([row(1, 1, "b1"), row(0, 2, "a2"), row(0, 1, "a1")], 3);
    expect(groups.map((group) => group.map((c) => c.id))).toEqual([["a1", "a2"], ["b1"], []]);
    expect(groups[0][0]).not.toHaveProperty("item_index");
    expect(groups[0][0]).not.toHaveProperty("rank");
  });

  it("ignores rows for items outside the list", () => {
    expect(groupMatchRows([{ ...candidate(), item_index: 5, rank: 1 }], 1)).toEqual([[]]);
  });
});

describe("chooseMatch", () => {
  const rule = { minScore: 0.6, minLead: 0.05 };
  const scored = (score: number, kcal = 100) => ({ score, kcal_per_100: kcal });

  it("chooses nothing from no candidates", () => {
    expect(chooseMatch([], rule)).toBeNull();
  });

  it("chooses nothing when the best score is too low", () => {
    expect(chooseMatch([scored(0.55)], rule)).toBeNull();
  });

  it("chooses a lone candidate that clears the score", () => {
    const only = scored(0.6);
    expect(chooseMatch([only], rule)).toBe(only);
  });

  it("chooses the best when it leads the next by the margin", () => {
    const best = scored(0.9);
    expect(chooseMatch([best, scored(0.7)], rule)).toBe(best);
  });

  it("holds back on a near tie between foods with different numbers", () => {
    expect(chooseMatch([scored(0.9, 61), scored(0.88, 50)], rule)).toBeNull();
  });

  it("still chooses on a near tie between foods whose calories are within 10%", () => {
    const best = scored(0.9, 61);
    expect(chooseMatch([best, scored(0.88, 60)], rule)).toBe(best);
  });

  it("uses the rule it is given", () => {
    expect(chooseMatch([scored(0.5)], { minScore: 0.4, minLead: 0 })).not.toBeNull();
  });
});

describe("portionForCapture", () => {
  const size = (quantity: number, unit: string, grams: number | null) => ({ quantity, unit, grams });

  it("uses a named portion that fits the unit, times the quantity", () => {
    expect(portionForCapture(candidate(), size(2, "large", 120))).toEqual({ amount: 122, portionLabel: "2 x 1 large", enteredAs: "as_sold" });
  });

  it("matches plural units", () => {
    const bread = candidate({ portions: [{ label: "1 slice", amount: 28 }] });
    expect(portionForCapture(bread, size(2, "slices", null))).toEqual({ amount: 56, portionLabel: "2 x 1 slice", enteredAs: "as_sold" });
  });

  it("uses the eaten grams when no portion fits", () => {
    expect(portionForCapture(candidate(), size(1, "bowl", 240))).toEqual({ amount: 240, portionLabel: "240 g", enteredAs: "as_sold" });
  });

  it("never fits a weight unit to a portion", () => {
    const odd = candidate({ portions: [{ label: "1 g packet", amount: 1 }] });
    expect(portionForCapture(odd, size(150, "g", 150))).toEqual({ amount: 150, portionLabel: "150 g", enteredAs: "as_sold" });
  });

  it("never fits ounces to an ounce portion", () => {
    const meat = candidate({ portions: [{ label: "2 oz", amount: 56 }] });
    expect(portionForCapture(meat, size(4, "oz", 113))).toEqual({ amount: 113, portionLabel: "113 g", enteredAs: "as_sold" });
  });

  it("never fits fluid ounces or other weight and volume units to a portion", () => {
    const juice = candidate({ portions: [{ label: "1 fl oz", amount: 30 }, { label: "1 lb", amount: 454 }, { label: "1 l", amount: 1000 }] });
    expect(portionForCapture(juice, size(8, "fl oz", 240)).portionLabel).toBe("240 g");
    expect(portionForCapture(juice, size(1, "lbs", 454)).portionLabel).toBe("454 g");
    expect(portionForCapture(juice, size(1, "liter", 1000)).portionLabel).toBe("1000 g");
  });

  it("scales by the portion's own count", () => {
    const onion = candidate({ portions: [{ label: "0.5 cup, chopped", amount: 80 }] });
    expect(portionForCapture(onion, size(1, "cup", 160))).toEqual({ amount: 160, portionLabel: "2 x 0.5 cup, chopped", enteredAs: "as_sold" });
    const bread = candidate({ portions: [{ label: "2 slices", amount: 56 }] });
    expect(portionForCapture(bread, size(2, "slices", 56))).toEqual({ amount: 56, portionLabel: "1 x 2 slices", enteredAs: "as_sold" });
  });

  it("reads a fraction as the portion's count and treats a label without a count as one", () => {
    const onion = candidate({ portions: [{ label: "1/2 cup", amount: 80 }] });
    expect(portionForCapture(onion, size(1, "cup", null))).toEqual({ amount: 160, portionLabel: "2 x 1/2 cup", enteredAs: "as_sold" });
    const bread = candidate({ portions: [{ label: "slice", amount: 28 }] });
    expect(portionForCapture(bread, size(3, "slice", null))).toEqual({ amount: 84, portionLabel: "3 x slice", enteredAs: "as_sold" });
  });

  it("counts a weight-first portion by the number before the unit's word, not the weight", () => {
    const bar = candidate({ portions: [{ label: "60 g (1 bar)", amount: 60 }] });
    expect(portionForCapture(bar, size(1, "bar", 60))).toEqual({ amount: 60, portionLabel: "1 x 60 g (1 bar)", enteredAs: "as_sold" });
    expect(portionForCapture(bar, size(2, "bars", null))).toEqual({ amount: 120, portionLabel: "2 x 60 g (1 bar)", enteredAs: "as_sold" });
    const tight = candidate({ portions: [{ label: "60g (1 bar)", amount: 60 }] });
    expect(portionForCapture(tight, size(1, "bar", 60))).toEqual({ amount: 60, portionLabel: "1 x 60g (1 bar)", enteredAs: "as_sold" });
  });

  it("treats a weight-first portion with no count before the unit's word as one", () => {
    const bar = candidate({ portions: [{ label: "60 g bar", amount: 60 }] });
    expect(portionForCapture(bar, size(2, "bar", null))).toEqual({ amount: 120, portionLabel: "2 x 60 g bar", enteredAs: "as_sold" });
  });

  it("reads a count across describing words before the unit's word", () => {
    const eggs = candidate({ portions: [{ label: "2 large eggs", amount: 100 }] });
    expect(portionForCapture(eggs, size(4, "eggs", null))).toEqual({ amount: 200, portionLabel: "2 x 2 large eggs", enteredAs: "as_sold" });
  });

  it("labels millilitre foods in ml", () => {
    const milk = candidate({ basis_unit: "ml", portions: [] });
    expect(portionForCapture(milk, size(1, "glass", 250)).portionLabel).toBe("250 ml");
  });

  it("falls back to the default portion with no grams and no fitting portion", () => {
    expect(portionForCapture(candidate(), size(1, "bowl", null))).toEqual({ amount: 61, portionLabel: "1 large", enteredAs: "as_sold" });
    expect(portionForCapture(candidate({ portions: [] }), size(1, "bowl", null))).toEqual({ amount: 100, portionLabel: "100 g", enteredAs: "as_sold" });
  });

  it("enters a dry food with a kind in Cooked mode, by the cup", () => {
    const penne = candidate({ name: "Penne", detail: null, kcal_per_100: 357, cooked_kind: "pasta", portions: [{ label: "2 oz", amount: 56 }] });
    expect(portionForCapture(penne, size(1, "cup", 140))).toEqual({ amount: 62.2, portionLabel: "1 cup cooked (62 g dry)", enteredAs: "cooked" });
  });

  it("enters a dry food with a kind in Cooked mode, by the eaten grams", () => {
    const penne = candidate({ name: "Penne", detail: null, kcal_per_100: 357, cooked_kind: "pasta", portions: [] });
    expect(portionForCapture(penne, size(1, "bowl", 225))).toEqual({ amount: 100, portionLabel: "225 g cooked (100 g dry)", enteredAs: "cooked" });
  });

  it("enters one cup cooked when there are no grams", () => {
    const penne = candidate({ name: "Penne", detail: null, kcal_per_100: 357, cooked_kind: "pasta", portions: [] });
    expect(portionForCapture(penne, size(1, "plate", null)).portionLabel).toBe("1 cup cooked (62 g dry)");
  });
});

describe("matchFoodsVia", () => {
  it("asks match_foods for every item's terms and groups the answer", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ ...candidate({ id: "x" }), item_index: 1, rank: 1 }], error: null });
    const groups = await matchFoodsVia({ rpc }, [["egg scrambled"], ["milk whole", "milk"]]);
    expect(rpc).toHaveBeenCalledWith("match_foods", { items: [{ search_terms: ["egg scrambled"] }, { search_terms: ["milk whole", "milk"] }] });
    expect(groups.map((group) => group.map((c) => c.id))).toEqual([[], ["x"]]);
  });

  it("asks for more candidates per item when told how many", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    await matchFoodsVia({ rpc }, [["egg"]], 10);
    expect(rpc).toHaveBeenCalledWith("match_foods", { items: [{ search_terms: ["egg"] }], per_item: 10 });
  });

  it("does not call the database for no items", async () => {
    const rpc = vi.fn();
    expect(await matchFoodsVia({ rpc }, [])).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("throws the database's error", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(matchFoodsVia({ rpc }, [["egg"]])).rejects.toThrow("boom");
  });
});

describe("RematchRequestSchema", () => {
  const body = { name: "Milk", detail: "fat free skim", brand: null, quantity: 1, unit: "glass", grams: 244, search_terms: ["milk fat free"] };

  it("accepts one answered item", () => {
    expect(RematchRequestSchema.parse(body)).toEqual(body);
  });

  it("needs a name and at least one search term", () => {
    expect(RematchRequestSchema.safeParse({ ...body, search_terms: [] }).success).toBe(false);
    expect(RematchRequestSchema.safeParse({ ...body, name: " " }).success).toBe(false);
  });
});

describe("RematchResponseSchema", () => {
  it("reads candidates, the pick, and whether the re-rank ran", () => {
    expect(RematchResponseSchema.parse({ candidates: [candidate()], pick: "egg", reranked: true })).toMatchObject({ pick: "egg", reranked: true });
    expect(RematchResponseSchema.safeParse({ candidates: [], pick: null }).success).toBe(false);
  });
});
