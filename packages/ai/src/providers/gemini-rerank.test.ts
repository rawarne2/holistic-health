import { ApiError } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import type { RerankItem } from "../rerank";
import type { GeminiClient } from "./gemini-json";
import { GEMINI_RERANK_MODEL, rerankWithGemini } from "./gemini-rerank";

const items: RerankItem[] = [
  {
    name: "Broccoli",
    detail: "steamed",
    brand: null,
    quantity: 1,
    unit: "cup",
    grams: 91,
    candidates: [
      { id: "raw", name: "Broccoli", detail: "raw", brand: null, kcal_per_100: 34 },
      { id: "cooked", name: "Broccoli", detail: "cooked, boiled", brand: null, kcal_per_100: 35 },
    ],
  },
  { name: "Chicken madeira", detail: null, brand: null, quantity: 1, unit: "plate", grams: 400, candidates: [{ id: "back", name: "Chicken", detail: "back", brand: null, kcal_per_100: 300 }] },
];
const usageMetadata = { promptTokenCount: 700, candidatesTokenCount: 30, thoughtsTokenCount: 20 };
const answer = { items: [{ item: 1, pick: 2 }, { item: 2, pick: null }] };

function ok(overrides: Record<string, unknown> = {}) {
  return { text: JSON.stringify(answer), candidates: [{ finishReason: "STOP" }], usageMetadata, ...overrides };
}

function fakeClient(response: unknown) {
  const generateContent = vi.fn().mockResolvedValue(response);
  return { client: { models: { generateContent } } as unknown as GeminiClient, generateContent };
}

describe("rerankWithGemini", () => {
  it("returns one pick per item, the model, and usage", async () => {
    const { client } = fakeClient(ok());
    await expect(rerankWithGemini(client, items)).resolves.toEqual({
      picks: ["cooked", null],
      model: GEMINI_RERANK_MODEL,
      usage: { input_tokens: 700, output_tokens: 50, cache_read_input_tokens: 0 },
    });
  });

  it("uses flash-lite at low thinking with the re-rank prompt and a JSON schema", async () => {
    const { client, generateContent } = fakeClient(ok());
    await rerankWithGemini(client, items);
    const request = generateContent.mock.calls[0][0];
    expect(request.model).toBe("gemini-3.5-flash-lite");
    expect(request.config.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(request.config.responseMimeType).toBe("application/json");
    expect(request.config.responseJsonSchema.properties.items.type).toBe("array");
    expect(request.config.systemInstruction).toContain("cooked");
    expect(request.contents[0].parts[0].text).toContain('Item 1: "Broccoli", steamed');
  });

  it("honours a model override", async () => {
    const { client, generateContent } = fakeClient(ok());
    const result = await rerankWithGemini(client, items, "gemini-3.6-flash");
    expect(generateContent.mock.calls[0][0].model).toBe("gemini-3.6-flash");
    expect(result.model).toBe("gemini-3.6-flash");
  });

  it.each([
    ["truncated", ok({ candidates: [{ finishReason: "MAX_TOKENS" }] })],
    ["refusal", ok({ candidates: [{ finishReason: "SAFETY" }], text: undefined })],
    ["unparseable", ok({ text: "not json" })],
    ["unparseable", ok({ text: JSON.stringify({ picks: ["cooked"] }) })],
  ])("throws RerankFailedError(%s)", async (reason, response) => {
    const { client } = fakeClient(response);
    await expect(rerankWithGemini(client, items)).rejects.toMatchObject({ name: "RerankFailedError", reason, spent: { model: GEMINI_RERANK_MODEL, usage: { input_tokens: expect.any(Number) } } });
  });

  it("turns a 429 into AiProviderError(busy)", async () => {
    const generateContent = vi.fn().mockRejectedValue(new ApiError({ status: 429, message: "slow down" }));
    const client = { models: { generateContent } } as unknown as GeminiClient;
    await expect(rerankWithGemini(client, items)).rejects.toMatchObject({ name: "AiProviderError", kind: "busy" });
  });
});
