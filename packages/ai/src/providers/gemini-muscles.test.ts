import { describe, expect, it, vi } from "vitest";
import type { MuscleInput } from "../muscles";
import type { GeminiClient } from "./gemini-json";
import { assignMusclesWithGemini, GEMINI_MUSCLES_MODEL } from "./gemini-muscles";

const batch: MuscleInput[] = [
  { id: "ex-curl", name: "dumbbell curl", equipment: "dumbbell", body_part: "upper arms", target: "biceps", secondary_muscles: ["forearms"], group_main: "biceps" },
];
const answers = { exercises: [{ id: "ex-curl", main: "biceps_short_head", secondary: ["brachialis"], confidence: "high" }] };
const usageMetadata = { promptTokenCount: 900, candidatesTokenCount: 40, thoughtsTokenCount: 10 };

describe("assignMusclesWithGemini", () => {
  it("uses the muscles model at low thinking with the muscles prompt and a JSON schema", async () => {
    const generateContent = vi.fn().mockResolvedValue({ text: JSON.stringify(answers), candidates: [{ finishReason: "STOP" }], usageMetadata });
    const client = { models: { generateContent } } as unknown as GeminiClient;
    const result = await assignMusclesWithGemini(client, batch);
    const request = generateContent.mock.calls[0][0];
    expect(request.model).toBe(GEMINI_MUSCLES_MODEL);
    expect(request.config.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(request.config.responseMimeType).toBe("application/json");
    expect(request.config.responseJsonSchema.properties.exercises.type).toBe("array");
    expect(request.config.systemInstruction).toContain("cardio");
    expect(request.contents[0].parts[0].text).toContain("ex-curl");
    expect(result).toEqual({ answers, model: GEMINI_MUSCLES_MODEL, usage: { input_tokens: 900, output_tokens: 50, cache_read_input_tokens: 0 } });
  });

  const failingClient = (response: object) =>
    ({ models: { generateContent: vi.fn().mockResolvedValue(response) } }) as unknown as GeminiClient;
  const spent = { input_tokens: 900, output_tokens: 50, cache_read_input_tokens: 0 };

  it("carries the spent tokens on a truncated answer", async () => {
    const client = failingClient({ text: "{", candidates: [{ finishReason: "MAX_TOKENS" }], usageMetadata });
    await expect(assignMusclesWithGemini(client, batch)).rejects.toMatchObject({ name: "MusclesFailedError", reason: "truncated", usage: spent });
  });

  it("carries the spent tokens when the JSON does not match the schema", async () => {
    const client = failingClient({ text: JSON.stringify({ exercises: [{ id: "ex-curl" }] }), candidates: [{ finishReason: "STOP" }], usageMetadata });
    await expect(assignMusclesWithGemini(client, batch)).rejects.toMatchObject({ name: "MusclesFailedError", reason: "unparseable", usage: spent });
  });

  it("has no usage when the response reports none", async () => {
    const client = failingClient({ text: "", candidates: [{ finishReason: "SAFETY" }] });
    const error = await assignMusclesWithGemini(client, batch).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ name: "MusclesFailedError", reason: "refusal" });
    expect((error as { usage?: unknown }).usage).toBeUndefined();
  });
});
