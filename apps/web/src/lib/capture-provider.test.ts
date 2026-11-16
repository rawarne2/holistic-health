import { describe, expect, it } from "vitest";
import { createCaptureProvider } from "./capture-provider";

describe("createCaptureProvider", () => {
  it("reports the AI as unavailable when the Gemini key is missing", async () => {
    const provider = createCaptureProvider({});
    await expect(provider({ text: "an apple" })).rejects.toMatchObject({ name: "AiProviderError", kind: "unavailable" });
  });

  it("builds a provider without calling the network when a key is set", () => {
    expect(typeof createCaptureProvider({ GEMINI_API_KEY: "test-key", GEMINI_MODEL: "" })).toBe("function");
  });
});
