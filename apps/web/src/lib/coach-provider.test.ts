import { OLLAMA_COACH_MODEL } from "@hh/ai";
import { describe, expect, it } from "vitest";
import { createCoachModel } from "./coach-provider";

describe("createCoachModel", () => {
  it("uses the default model unless settings name another; blank means the default", () => {
    expect(createCoachModel({}).name).toBe(OLLAMA_COACH_MODEL);
    expect(createCoachModel({ OLLAMA_HOST: "", OLLAMA_COACH_MODEL: "" }).name).toBe(OLLAMA_COACH_MODEL);
    expect(createCoachModel({ OLLAMA_COACH_MODEL: "other:7b" }).name).toBe("other:7b");
  });

  it("fails at once, as unavailable, when Ollama is not running", async () => {
    // Port 1: nothing listens there.
    const model = createCoachModel({ OLLAMA_HOST: "http://127.0.0.1:1" });
    await expect(model.classify([{ role: "user", content: "Hi" }])).rejects.toMatchObject({ name: "AiProviderError", kind: "unavailable" });
  });
});
