import { describe, expect, it } from "vitest";
import type { ModifyItemRequest } from "@hh/shared";
import { ModifyAnswerSchema, ModifyFailedError, modifyPrompt, revisedItemFromAnswer } from "./modify";
import { MODIFY_SYSTEM_PROMPT } from "./prompts/modify-system";

const oatmeal: ModifyItemRequest = {
  name: "Oatmeal",
  detail: "with water",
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

const answer = {
  name: " Oatmeal ",
  detail: "made with whole milk",
  brand: "",
  search_terms: ["oatmeal cooked with whole milk", "Oatmeal cooked with whole milk", "oatmeal cooked"],
  quantity: 1,
  unit: " large bowl ",
  grams: 360,
  confidence: "medium",
  packaged: false,
  estimate_per_100: { kcal: 110, protein_g: 4.5, carbs_g: 14, fat_g: 4 },
};

describe("modifyPrompt", () => {
  it("shows the item as logged, the numbers for its portion, and the change in quotes", () => {
    const prompt = modifyPrompt(oatmeal);
    expect(prompt).toContain('Name: "Oatmeal"');
    expect(prompt).toContain("Detail: with water");
    expect(prompt).toContain("Portion: 1 bowl (240 g)");
    expect(prompt).toContain("168 kcal, 6 g protein, 28.8 g carbs, 3.6 g fat");
    expect(prompt).toContain('The change: "it was a large bowl, made with whole milk"');
    expect(prompt).not.toContain("Brand:");
  });

  it("names the brand when there is one and leaves out a weight it does not know", () => {
    const prompt = modifyPrompt({ ...oatmeal, brand: "Quaker", grams: null });
    expect(prompt).toContain("Brand: Quaker");
    expect(prompt).toContain("Portion: 1 bowl\n");
  });
});

describe("ModifyAnswerSchema", () => {
  it("is a meal item without a question", () => {
    expect(ModifyAnswerSchema.safeParse(answer).success).toBe(true);
    expect(Object.keys(ModifyAnswerSchema.shape)).not.toContain("question");
  });
});

describe("revisedItemFromAnswer", () => {
  it("tidies the answer into a meal item draft with no question", () => {
    expect(revisedItemFromAnswer(answer)).toEqual({
      ...answer,
      name: "Oatmeal",
      brand: null,
      unit: "large bowl",
      search_terms: ["oatmeal cooked with whole milk", "oatmeal cooked"],
      question: null,
    });
  });

  it("throws ModifyFailedError(unparseable) for an answer that is not an item", () => {
    expect(() => revisedItemFromAnswer({ name: "Oatmeal" })).toThrow(ModifyFailedError);
    expect(() => revisedItemFromAnswer(null)).toThrow(expect.objectContaining({ reason: "unparseable" }));
  });
});

describe("MODIFY_SYSTEM_PROMPT", () => {
  it("asks for an estimate of the whole revised item, including what the change adds", () => {
    expect(MODIFY_SYSTEM_PROMPT).toContain("the whole revised item as eaten");
    expect(MODIFY_SYSTEM_PROMPT).toContain("Oatmeal made with whole milk");
  });

  it("uses the database's words for what an item is made with, and keeps portion words out of detail", () => {
    expect(MODIFY_SYSTEM_PROMPT).toContain('"oatmeal made with milk"');
    expect(MODIFY_SYSTEM_PROMPT).toContain('Portion words such as "large bowl"');
  });
});
