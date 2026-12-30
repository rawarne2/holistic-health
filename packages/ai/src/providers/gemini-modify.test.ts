import { ApiError } from "@google/genai";
import type { ModifyItemRequest } from "@hh/shared";
import { describe, expect, it, vi } from "vitest";
import type { GeminiClient } from "./gemini-json";
import { GEMINI_MODIFY_MODEL, modifyItemWithGemini } from "./gemini-modify";

const input: ModifyItemRequest = {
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
const answer = {
  name: "Oatmeal",
  detail: "made with whole milk",
  brand: null,
  search_terms: ["oatmeal cooked with whole milk"],
  quantity: 1,
  unit: "large bowl",
  grams: 360,
  confidence: "medium",
  packaged: false,
  estimate_per_100: { kcal: 110, protein_g: 4.5, carbs_g: 14, fat_g: 4 },
};
const usageMetadata = { promptTokenCount: 500, candidatesTokenCount: 80, thoughtsTokenCount: 20 };

function ok(overrides: Record<string, unknown> = {}) {
  return { text: JSON.stringify(answer), candidates: [{ finishReason: "STOP" }], usageMetadata, ...overrides };
}

function fakeClient(response: unknown) {
  const generateContent = vi.fn().mockResolvedValue(response);
  return { client: { models: { generateContent } } as unknown as GeminiClient, generateContent };
}

describe("modifyItemWithGemini", () => {
  it("returns the revised item with no question, the model, and usage", async () => {
    const { client } = fakeClient(ok());
    await expect(modifyItemWithGemini(client, input)).resolves.toEqual({
      draft: { ...answer, question: null },
      model: GEMINI_MODIFY_MODEL,
      usage: { input_tokens: 500, output_tokens: 100, cache_read_input_tokens: 0 },
    });
  });

  it("uses flash-lite at low thinking with the modify prompt and a JSON schema without a question", async () => {
    const { client, generateContent } = fakeClient(ok());
    await modifyItemWithGemini(client, input);
    const request = generateContent.mock.calls[0][0];
    expect(request.model).toBe("gemini-3.5-flash-lite");
    expect(request.config.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(request.config.responseMimeType).toBe("application/json");
    expect(request.config.responseJsonSchema.properties.estimate_per_100).toBeDefined();
    expect(request.config.responseJsonSchema.properties.question).toBeUndefined();
    expect(request.config.systemInstruction).toContain("search_terms");
    expect(request.contents[0].parts[0].text).toContain('The change: "it was a large bowl, made with whole milk"');
  });

  it("honours a model override", async () => {
    const { client, generateContent } = fakeClient(ok());
    const result = await modifyItemWithGemini(client, input, "gemini-3.6-flash");
    expect(generateContent.mock.calls[0][0].model).toBe("gemini-3.6-flash");
    expect(result.model).toBe("gemini-3.6-flash");
  });

  it.each([
    ["truncated", ok({ candidates: [{ finishReason: "MAX_TOKENS" }] })],
    ["refusal", ok({ candidates: [{ finishReason: "SAFETY" }], text: undefined })],
    ["unparseable", ok({ text: "not json" })],
    ["unparseable", ok({ text: JSON.stringify({ name: "Oatmeal" }) })],
  ])("throws ModifyFailedError(%s)", async (reason, response) => {
    const { client } = fakeClient(response);
    await expect(modifyItemWithGemini(client, input)).rejects.toMatchObject({ name: "ModifyFailedError", reason, spent: { model: GEMINI_MODIFY_MODEL, usage: { input_tokens: expect.any(Number) } } });
  });

  it("turns a 429 into AiProviderError(busy)", async () => {
    const generateContent = vi.fn().mockRejectedValue(new ApiError({ status: 429, message: "slow down" }));
    const client = { models: { generateContent } } as unknown as GeminiClient;
    await expect(modifyItemWithGemini(client, input)).rejects.toMatchObject({ name: "AiProviderError", kind: "busy" });
  });
});
