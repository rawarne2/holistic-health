import { ApiError } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import type { LabelDraft } from "@hh/shared";
import { GEMINI_LABEL_MODEL, readLabelWithGemini } from "./gemini-label";
import type { GeminiCaptureClient } from "./gemini";

const draft: LabelDraft = {
  is_nutrition_label: true,
  product_name: "Honey Almond Granola",
  brand: "Kirkland",
  serving_label: "2/3 cup",
  serving_amount: 55,
  serving_unit: "g",
  sold_state: null,
  servings_per_container: 18,
  kcal: 260,
  protein_g: 6,
  carbs_g: 36,
  fat_g: 11,
  sat_fat_g: 1,
  fiber_g: 4,
  sugar_g: 12,
  sodium_mg: 95,
};
const usageMetadata = { promptTokenCount: 1800, candidatesTokenCount: 160, thoughtsTokenCount: 40 };
const labelPhoto = { media_type: "image/jpeg" as const, data: "TEFCRUw=" };
const frontPhoto = { media_type: "image/jpeg" as const, data: "RlJPTlQ=" };

function ok(overrides: Record<string, unknown> = {}) {
  return { text: JSON.stringify(draft), candidates: [{ finishReason: "STOP" }], usageMetadata, ...overrides };
}

function fakeClient(response: unknown) {
  const generateContent = vi.fn().mockResolvedValue(response);
  return { client: { models: { generateContent } } as unknown as GeminiCaptureClient, generateContent };
}

describe("readLabelWithGemini", () => {
  it("returns the draft, the model, and usage", async () => {
    const { client } = fakeClient(ok());
    await expect(readLabelWithGemini(client, { label: labelPhoto })).resolves.toEqual({
      draft,
      model: GEMINI_LABEL_MODEL,
      usage: { input_tokens: 1800, output_tokens: 200, cache_read_input_tokens: 0 },
    });
  });

  it("uses the lite model at low thinking and sends both photos before the instruction", async () => {
    const { client, generateContent } = fakeClient(ok());
    await readLabelWithGemini(client, { label: labelPhoto, front: frontPhoto });
    const request = generateContent.mock.calls[0][0];
    expect(request.model).toBe("gemini-3.5-flash-lite");
    expect(request.config.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(request.config.responseMimeType).toBe("application/json");
    expect(request.config.responseJsonSchema.properties.kcal).toBeDefined();
    const parts = request.contents[0].parts;
    expect(parts[0]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "TEFCRUw=" } });
    expect(parts[1]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "RlJPTlQ=" } });
    expect(parts[2].text).toContain("first photo");
  });

  it("sends only the label photo when there is no front photo", async () => {
    const { client, generateContent } = fakeClient(ok());
    await readLabelWithGemini(client, { label: labelPhoto });
    const parts = generateContent.mock.calls[0][0].contents[0].parts;
    expect(parts).toHaveLength(2);
    expect(parts[1].text).not.toContain("second photo");
  });

  it("asks for the vitamins and minerals as printed, and returns them in the app's units", async () => {
    const vitamins_and_minerals = [
      { nutrient: "Calcium", amount: 260, unit: "mg", percent_dv: 20 },
      { nutrient: "Vitamin C", amount: null, unit: null, percent_dv: 10 },
    ];
    const { client, generateContent } = fakeClient(ok({ text: JSON.stringify({ ...draft, vitamins_and_minerals }) }));
    const result = await readLabelWithGemini(client, { label: labelPhoto });
    expect(result.draft).toEqual({ ...draft, micronutrients: { calcium_mg: 260, vitamin_c_mg: 9 } });
    const { systemInstruction, responseJsonSchema } = generateContent.mock.calls[0][0].config;
    const { nutrient } = responseJsonSchema.properties.vitamins_and_minerals.items.properties;
    expect(nutrient.enum).toEqual(expect.arrayContaining(["Vitamin D", "Calcium", "Iron", "Potassium", "Cholesterol"]));
    expect(responseJsonSchema.properties.micronutrients).toBeUndefined();
    expect(systemInstruction).toContain('"vitamins_and_minerals"');
  });

  it("still reads the label when the vitamins and minerals make no sense", async () => {
    const { client } = fakeClient(ok({ text: JSON.stringify({ ...draft, vitamins_and_minerals: [{ nutrient: "Chromium" }] }) }));
    await expect(readLabelWithGemini(client, { label: labelPhoto })).resolves.toMatchObject({ draft });
  });

  it.each([
    ["not_a_label", ok({ text: JSON.stringify({ ...draft, is_nutrition_label: false }) })],
    ["truncated", ok({ candidates: [{ finishReason: "MAX_TOKENS" }] })],
    ["refusal", ok({ candidates: [{ finishReason: "SAFETY" }], text: undefined })],
    ["unparseable", ok({ text: "not json" })],
    ["unparseable", ok({ text: JSON.stringify({ kcal: 100 }) })],
  ])("throws LabelFailedError(%s)", async (reason, response) => {
    const { client } = fakeClient(response);
    await expect(readLabelWithGemini(client, { label: labelPhoto })).rejects.toMatchObject({ name: "LabelFailedError", reason, spent: { model: GEMINI_LABEL_MODEL, usage: { input_tokens: expect.any(Number) } } });
  });

  it("turns a 429 into busy and a timeout into unavailable", async () => {
    const busy = { models: { generateContent: vi.fn().mockRejectedValue(new ApiError({ status: 429, message: "slow down" })) } };
    await expect(readLabelWithGemini(busy as unknown as GeminiCaptureClient, { label: labelPhoto })).rejects.toMatchObject({
      name: "AiProviderError",
      kind: "busy",
    });
    const timeout = { models: { generateContent: vi.fn().mockRejectedValue(new Error("aborted due to timeout")) } };
    await expect(readLabelWithGemini(timeout as unknown as GeminiCaptureClient, { label: labelPhoto })).rejects.toMatchObject({
      name: "AiProviderError",
      kind: "unavailable",
    });
  });
});
