import { OLLAMA_COACH_MODEL } from "@hh/ai";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { createCoachModel } from "./coach-provider";

/** A deadline that never comes. */
const open = new AbortController().signal;

describe("createCoachModel", () => {
  it("uses the default model unless settings name another; blank means the default", () => {
    expect(createCoachModel({}, open).name).toBe(OLLAMA_COACH_MODEL);
    expect(createCoachModel({ OLLAMA_HOST: "", OLLAMA_COACH_MODEL: "" }, open).name).toBe(OLLAMA_COACH_MODEL);
    expect(createCoachModel({ OLLAMA_COACH_MODEL: "other:7b" }, open).name).toBe("other:7b");
  });

  it("fails at once, as unavailable, when Ollama is not running", async () => {
    // Port 1: nothing listens there.
    const model = createCoachModel({ OLLAMA_HOST: "http://127.0.0.1:1" }, open);
    await expect(model.classify([{ role: "user", content: "Hi" }])).rejects.toMatchObject({ name: "AiProviderError", kind: "unavailable" });
  });

  it.each([
    ["the answer's deadline passes", (deadline: AbortController) => void setTimeout(() => deadline.abort(), 50), undefined],
    ["one call takes too long", () => {}, 50],
  ])("gives up on a call that hangs when %s", async (_, arrange, callTimeoutMs) => {
    const server = createServer(() => {}).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    try {
      const deadline = new AbortController();
      const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const model = createCoachModel({ OLLAMA_HOST: host }, deadline.signal, callTimeoutMs);
      arrange(deadline);
      await expect(model.classify([{ role: "user", content: "Hi" }])).rejects.toThrow();
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
