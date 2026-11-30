import { describe, expect, it } from "vitest";
import { RERANK_SYSTEM_PROMPT } from "./prompts/rerank-system";
import { hasCandidates, picksFromAnswer, RerankFailedError, rerankPrompt, type RerankItem } from "./rerank";

const candidate = (id: string, name: string, kcal: number, detail: string | null = null, brand: string | null = null) => ({
  id,
  name,
  detail,
  brand,
  kcal_per_100: kcal,
});

const broccoli: RerankItem = {
  name: "Broccoli",
  detail: "steamed",
  brand: null,
  quantity: 1,
  unit: "cup",
  grams: 91,
  candidates: [candidate("raw", "Broccoli", 34, "raw"), candidate("cooked", "Broccoli", 35.2, "cooked, boiled, drained")],
};
const cola: RerankItem = {
  name: "Cola",
  detail: null,
  brand: "Coca-Cola",
  quantity: 12,
  unit: "fl oz",
  grams: null,
  candidates: [candidate("rum", "Rum and cola", 90), candidate("coke", "Soft drink", 42, "cola", "Coca-Cola")],
};
const sauce: RerankItem = { name: "House sauce", detail: null, brand: null, quantity: 1, unit: "tbsp", grams: 15, candidates: [] };

describe("rerankPrompt", () => {
  it("lists each item with its portion and numbered candidates with kcal per 100 g", () => {
    const prompt = rerankPrompt([broccoli, cola]);
    expect(prompt).toContain('Item 1: "Broccoli", steamed; 1 cup (91 g)');
    expect(prompt).toContain("  1. Broccoli, raw | 34 kcal");
    expect(prompt).toContain("  2. Broccoli, cooked, boiled, drained | 35 kcal");
    expect(prompt).toContain('Item 2: "Cola", brand Coca-Cola; 12 fl oz');
    expect(prompt).toContain("  2. Soft drink, cola [Coca-Cola] | 42 kcal");
    expect(prompt).not.toContain("(null");
  });

  it("leaves out items with no candidates but keeps the others' numbers", () => {
    const prompt = rerankPrompt([sauce, broccoli]);
    expect(prompt).not.toContain("House sauce");
    expect(prompt).toContain('Item 2: "Broccoli"');
  });

  it("offers at most 10 candidates per item", () => {
    const many = { ...broccoli, candidates: Array.from({ length: 12 }, (_, i) => candidate(`c${i}`, `Food ${i}`, 100)) };
    const prompt = rerankPrompt([many]);
    expect(prompt).toContain("10. Food 9");
    expect(prompt).not.toContain("11. Food 10");
  });
});

describe("picksFromAnswer", () => {
  it("turns each item's candidate number into its id, and null into null", () => {
    const answer = { items: [{ item: 1, pick: 2 }, { item: 2, pick: null }] };
    expect(picksFromAnswer([broccoli, cola], answer)).toEqual(["cooked", null]);
  });

  it("counts a number outside the item's list, a missing item, or an item with no candidates as null", () => {
    const answer = { items: [{ item: 1, pick: 3 }, { item: 3, pick: 1 }, { item: 9, pick: 1 }] };
    expect(picksFromAnswer([broccoli, cola, sauce], answer)).toEqual([null, null, null]);
  });

  it("ignores a candidate number past the 10 offered", () => {
    const many = { ...broccoli, candidates: Array.from({ length: 12 }, (_, i) => candidate(`c${i}`, `Food ${i}`, 100)) };
    expect(picksFromAnswer([many], { items: [{ item: 1, pick: 11 }] })).toEqual([null]);
    expect(picksFromAnswer([many], { items: [{ item: 1, pick: 10 }] })).toEqual(["c9"]);
  });

  it("uses an item's first answer when it is answered twice", () => {
    expect(picksFromAnswer([broccoli], { items: [{ item: 1, pick: 1 }, { item: 1, pick: 2 }] })).toEqual(["raw"]);
  });

  it.each([[null], ["picks"], [{ items: [{ item: 1, pick: "raw" }] }], [{ picks: [1] }]])(
    "throws RerankFailedError(unparseable) for %j",
    (answer) => {
      expect(() => picksFromAnswer([broccoli], answer)).toThrow(RerankFailedError);
      expect(() => picksFromAnswer([broccoli], answer)).toThrow(expect.objectContaining({ reason: "unparseable" }));
    },
  );
});

describe("hasCandidates", () => {
  it("is true when any item has a candidate", () => {
    expect(hasCandidates([sauce, broccoli])).toBe(true);
    expect(hasCandidates([sauce])).toBe(false);
    expect(hasCandidates([])).toBe(false);
  });
});

describe("RERANK_SYSTEM_PROMPT", () => {
  it("rejects a candidate that leaves out an ingredient or preparation the item names", () => {
    expect(RERANK_SYSTEM_PROMPT).toContain("When the item names an added ingredient or a preparation");
    expect(RERANK_SYSTEM_PROMPT).toContain("a candidate without it does not fit");
  });
});
