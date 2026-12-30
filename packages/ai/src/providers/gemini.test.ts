import { ApiError } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import type { CaptureDraft } from "@hh/shared";
import { WORKOUT_MODE_HINT } from "../capture";
import { GEMINI_CAPTURE_MODEL, parseCaptureWithGemini, type GeminiCaptureClient } from "./gemini";

const mealDraft: CaptureDraft = {
  kind: "meal",
  meal: { meal_type: "breakfast", items: [{ name: "Banana", detail: null, brand: null, search_terms: ["banana raw"], quantity: 1, unit: "medium", grams: 118, confidence: "high", packaged: false, estimate_per_100: { kcal: 89, protein_g: 1.1, carbs_g: 22.8, fat_g: 0.3 }, question: null }] },
  workout: null,
  question: null,
};
const usageMetadata = { promptTokenCount: 1200, cachedContentTokenCount: 200, candidatesTokenCount: 250, thoughtsTokenCount: 50 };

function ok(overrides: Record<string, unknown> = {}) {
  return { text: JSON.stringify(mealDraft), candidates: [{ finishReason: "STOP" }], usageMetadata, ...overrides };
}

function fakeClient(response: unknown) {
  const generateContent = vi.fn().mockResolvedValue(response);
  return { client: { models: { generateContent } } as unknown as GeminiCaptureClient, generateContent };
}

describe("parseCaptureWithGemini", () => {
  it("returns the draft, the model, and usage in the shared token shape", async () => {
    const { client } = fakeClient(ok());
    await expect(parseCaptureWithGemini(client, { text: "a banana" })).resolves.toEqual({
      draft: mealDraft,
      model: GEMINI_CAPTURE_MODEL,
      // cached tokens are reported separately, and thinking counts as output
      usage: { input_tokens: 1000, output_tokens: 300, cache_read_input_tokens: 200 },
    });
  });

  it("sends the image before the text, asks for JSON, and thinks at low level", async () => {
    const { client, generateContent } = fakeClient(ok());
    await parseCaptureWithGemini(client, { text: "breakfast", image: { media_type: "image/jpeg", data: "QUJD" } });
    const request = generateContent.mock.calls[0][0];
    expect(request.model).toBe("gemini-3.5-flash-lite");
    expect(request.contents).toEqual([
      { role: "user", parts: [{ inlineData: { mimeType: "image/jpeg", data: "QUJD" } }, { text: "breakfast" }] },
    ]);
    expect(request.config.responseMimeType).toBe("application/json");
    expect(request.config.responseJsonSchema.properties.kind.enum).toEqual(["meal", "workout", "unclear"]);
    expect(request.config.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(request.config.systemInstruction).toContain("draft log entry");
    expect(request.config.systemInstruction).toContain("search_terms");
  });

  it("adds the workout hint before the text in workout mode", async () => {
    const { client, generateContent } = fakeClient(ok());
    await parseCaptureWithGemini(client, { text: "3x8 bench", mode: "workout" });
    expect(generateContent.mock.calls[0][0].contents[0].parts).toEqual([{ text: `${WORKOUT_MODE_HINT}\n\n3x8 bench` }]);
  });

  it("uses a default instruction when only an image is sent, and honours a model override", async () => {
    const { client, generateContent } = fakeClient(ok());
    const result = await parseCaptureWithGemini(client, { image: { media_type: "image/png", data: "QUJD" } }, "gemini-4-hydrogen");
    expect(generateContent.mock.calls[0][0].contents[0].parts[1]).toEqual({ text: "Log what is in this photo." });
    expect(generateContent.mock.calls[0][0].model).toBe("gemini-4-hydrogen");
    expect(result.model).toBe("gemini-4-hydrogen");
  });

  it.each([
    ["truncated", ok({ candidates: [{ finishReason: "MAX_TOKENS" }] })],
    ["refusal", ok({ candidates: [{ finishReason: "SAFETY" }], text: undefined })],
    ["refusal", { promptFeedback: { blockReason: "SAFETY" }, usageMetadata }],
    ["unparseable", ok({ text: undefined })],
    ["unparseable", ok({ text: "not json" })],
    ["unparseable", ok({ text: JSON.stringify({ kind: "sleep" }) })],
    ["incoherent", ok({ text: JSON.stringify({ ...mealDraft, meal: null }) })],
  ])("throws CaptureFailedError(%s)", async (reason, response) => {
    const { client } = fakeClient(response);
    await expect(parseCaptureWithGemini(client, { text: "x" })).rejects.toMatchObject({ name: "CaptureFailedError", reason, spent: { model: GEMINI_CAPTURE_MODEL, usage: { input_tokens: expect.any(Number) } } });
  });

  it.each([
    [429, "busy"],
    [503, "unavailable"],
    [400, "unavailable"],
  ])("turns a Gemini API error with status %i into AiProviderError(%s)", async (status, kind) => {
    const generateContent = vi.fn().mockRejectedValue(new ApiError({ status, message: "boom" }));
    const client = { models: { generateContent } } as unknown as GeminiCaptureClient;
    await expect(parseCaptureWithGemini(client, { text: "x" })).rejects.toMatchObject({ name: "AiProviderError", kind, status });
  });

  it("treats a timeout or network failure as the AI being unavailable", async () => {
    const generateContent = vi.fn().mockRejectedValue(new Error("The operation was aborted due to timeout"));
    const client = { models: { generateContent } } as unknown as GeminiCaptureClient;
    await expect(parseCaptureWithGemini(client, { text: "x" })).rejects.toMatchObject({ name: "AiProviderError", kind: "unavailable" });
  });
});
