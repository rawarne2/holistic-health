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
});
