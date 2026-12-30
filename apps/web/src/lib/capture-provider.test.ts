import { CLAUDE_MODIFY_MODEL, CLAUDE_RERANK_MODEL, GEMINI_CAPTURE_MODEL, GEMINI_LABEL_MODEL } from "@hh/ai";
import { describe, expect, it } from "vitest";
import { createCaptureProvider, createLabelProvider, createModifyProvider, createRerankProvider, modelFor } from "./capture-provider";

describe("createCaptureProvider", () => {
  it("reports the AI as unavailable when the Gemini key is missing", async () => {
    const provider = createCaptureProvider({});
    await expect(provider({ text: "an apple" })).rejects.toMatchObject({ name: "AiProviderError", kind: "unavailable" });
  });

  it("builds a provider without calling the network when a key is set", () => {
    expect(typeof createCaptureProvider({ GEMINI_API_KEY: "test-key", GEMINI_MODEL: "" })).toBe("function");
  });

  it("reports label reading as unavailable when the Gemini key is missing, even with AI_PROVIDER=claude", async () => {
    const provider = createLabelProvider({ AI_PROVIDER: "claude" });
    await expect(provider({ label: { media_type: "image/jpeg", data: "QUJD" } })).rejects.toMatchObject({
      name: "AiProviderError",
      kind: "unavailable",
    });
  });
});

describe("createRerankProvider", () => {
  it("reports the AI as unavailable when the Gemini key is missing", async () => {
    await expect(createRerankProvider({})([])).rejects.toMatchObject({ name: "AiProviderError", kind: "unavailable" });
  });

  it("builds a provider without calling the network, for either AI_PROVIDER", () => {
    expect(typeof createRerankProvider({ GEMINI_API_KEY: "test-key", GEMINI_RERANK_MODEL: "" })).toBe("function");
    expect(typeof createRerankProvider({ AI_PROVIDER: "claude" })).toBe("function");
  });
});

describe("createModifyProvider", () => {
  const input = { name: "Oatmeal", detail: null, brand: null, quantity: 1, unit: "bowl", grams: 240, kcal: 168, protein_g: 6, carbs_g: 28.8, fat_g: 3.6, instruction: "with milk" };

  it("reports the AI as unavailable when the Gemini key is missing", async () => {
    await expect(createModifyProvider({})(input)).rejects.toMatchObject({ name: "AiProviderError", kind: "unavailable" });
  });

  it("builds a provider without calling the network, for either AI_PROVIDER", () => {
    expect(typeof createModifyProvider({ GEMINI_API_KEY: "test-key", GEMINI_MODIFY_MODEL: "" })).toBe("function");
    expect(typeof createModifyProvider({ AI_PROVIDER: "claude" })).toBe("function");
  });
});

describe("modelFor", () => {
  it("names the model each provider asks for: the setting, or its default", () => {
    expect(modelFor("capture", { GEMINI_MODEL: "gemini-3.8-flash" })).toBe("gemini-3.8-flash");
    expect(modelFor("capture", { GEMINI_MODEL: "" })).toBe(GEMINI_CAPTURE_MODEL);
    expect(modelFor("rerank", { AI_PROVIDER: "claude", GEMINI_RERANK_MODEL: "x" })).toBe(CLAUDE_RERANK_MODEL);
    expect(modelFor("modify", { AI_PROVIDER: "claude" })).toBe(CLAUDE_MODIFY_MODEL);
  });

  it("is Gemini's for labels, whatever AI_PROVIDER says", () => {
    expect(modelFor("label", { AI_PROVIDER: "claude" })).toBe(GEMINI_LABEL_MODEL);
  });
});
