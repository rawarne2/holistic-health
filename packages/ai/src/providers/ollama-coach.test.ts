import type { ChatRequest, ChatResponse } from "ollama";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CoachTools } from "../coach";
import { OLLAMA_COACH_MODEL, ollamaCoach, type OllamaClient } from "./ollama-coach";

type Said = { content?: string; tool_calls?: { function: { name: string; arguments: Record<string, unknown> } }[]; done_reason?: string };
const response = ({ content = "", tool_calls, done_reason = "stop" }: Said): ChatResponse =>
  ({ message: { role: "assistant", content, ...(tool_calls ? { tool_calls } : {}) }, done_reason, prompt_eval_count: 100, eval_count: 20 }) as ChatResponse;
const call = (name: string, args: Record<string, unknown>) => ({ tool_calls: [{ function: { name, arguments: args } }] });

/** Answers in turn; the last answer repeats. Keeps a copy of each request, as the message list is reused. */
function fakeClient(...said: (Said | Error)[]) {
  const requests: ChatRequest[] = [];
  const client: OllamaClient = {
    chat: async (request) => {
      requests.push(structuredClone(request));
      const next = said.length > 1 ? said.shift()! : said[0]!;
      if (next instanceof Error) throw next;
      return response(next);
    },
  };
  return { client, requests };
}

const tools = () => ({ get_day: vi.fn(async (day: string) => `day ${day}`), get_range: vi.fn(async (from: string, to: string) => `range ${from} ${to}`) }) satisfies CoachTools;
const ask = (client: OllamaClient, extra: Partial<Parameters<ReturnType<typeof ollamaCoach>["reply"]>[0]> = {}) =>
  ollamaCoach(client).reply({ system: "SYSTEM", turns: [{ role: "coach", content: "Hi" }, { role: "user", content: "hello" }], tools: tools(), correction: null, ...extra });
const status = (code: number) => Object.assign(new Error("model not found"), { name: "ResponseError", status_code: code });

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  log.mockRestore();
});

describe("reply", () => {
  it("sends the system text and turns, with no streaming or thinking", async () => {
    const { client, requests } = fakeClient({ content: " All good. " });
    await expect(ask(client)).resolves.toEqual({ text: "All good.", toolText: [], usage: { input_tokens: 100, output_tokens: 20 } });
    expect(requests[0]).toMatchObject({ model: OLLAMA_COACH_MODEL, stream: false, think: false, options: { temperature: 0.3, num_ctx: 8192 } });
    expect(requests[0]!.options!.num_predict).toBeGreaterThan(0);
    expect(requests[0]!.messages).toEqual([
      { role: "system", content: "SYSTEM" },
      { role: "assistant", content: "Hi" },
      { role: "user", content: "hello" },
    ]);
    expect(requests[0]!.tools!.map((t) => t.function.name)).toEqual(["get_day", "get_range"]);
  });

  it("runs a tool, gives the result back, and adds up the tokens", async () => {
    const { client, requests } = fakeClient(call("get_day", { day: "2026-12-10" }), { content: "Salmon." });
    const used = tools();
    await expect(ask(client, { tools: used })).resolves.toEqual({ text: "Salmon.", toolText: ["day 2026-12-10"], usage: { input_tokens: 200, output_tokens: 40 } });
    expect(used.get_day).toHaveBeenCalledWith("2026-12-10");
    expect(requests[1]!.messages!.at(-1)).toEqual({ role: "tool", tool_name: "get_day", content: "day 2026-12-10" });
    expect(requests[1]!.messages!.at(-2)!.tool_calls).toHaveLength(1);
  });

  it.each([
    ["get_day", { day: "December 10" }],
    ["get_day", {}],
    ["get_day", { day: "2026-02-30" }],
    ["get_range", { from: "2026-12-10", to: "2026-12-01" }],
    ["get_range", { from: "2026-10-01", to: "2026-12-01" }],
    ["delete_day", { day: "2026-12-10" }],
  ])("answers a bad call to %s %j with what is wrong", async (name, args) => {
    const { client, requests } = fakeClient(call(name, args), { content: "Sorry, which day?" });
    const used = tools();
    const result = await ask(client, { tools: used });
    expect(result).toMatchObject({ text: "Sorry, which day?", toolText: [] });
    expect(used.get_day).not.toHaveBeenCalled();
    expect(used.get_range).not.toHaveBeenCalled();
    expect(requests[1]!.messages!.at(-1)!.content).toMatch(/^Error: /);
  });

  it("takes a range of 31 days, both ends counted, and not 32", async () => {
    const used = tools();
    await ask(fakeClient(call("get_range", { from: "2026-12-01", to: "2026-12-31" }), { content: "ok" }).client, { tools: used });
    expect(used.get_range).toHaveBeenCalledOnce();
    await ask(fakeClient(call("get_range", { from: "2026-11-30", to: "2026-12-31" }), { content: "ok" }).client, { tools: used });
    expect(used.get_range).toHaveBeenCalledOnce();
  });

  it("points from a range to get_day for the details", async () => {
    const { client, requests } = fakeClient(call("get_range", { from: "2026-12-01", to: "2026-12-14" }), { content: "ok" });
    await ask(client);
    expect(requests[1]!.messages!.at(-1)!.content).toMatch(/^range 2026-12-01 2026-12-14\n.*get_day/);
  });

  it("reads a range of one day as that day in detail", async () => {
    const used = tools();
    await ask(fakeClient(call("get_range", { from: "2026-12-10", to: "2026-12-10" }), { content: "ok" }).client, { tools: used });
    expect(used.get_day).toHaveBeenCalledWith("2026-12-10");
    expect(used.get_range).not.toHaveBeenCalled();
  });

  it("goes on when a tool cannot read the log", async () => {
    const used = tools();
    used.get_day.mockRejectedValue(new Error("db down"));
    const { client, requests } = fakeClient(call("get_day", { day: "2026-12-10" }), { content: "I can't see that day right now." });
    await expect(ask(client, { tools: used })).resolves.toMatchObject({ text: "I can't see that day right now.", toolText: [] });
    expect(requests[1]!.messages!.at(-1)!.content).toMatch(/^Error: /);
    expect(log).toHaveBeenCalledOnce();
  });

  it("stops after three rounds of tools: the fourth request offers none", async () => {
    const { client, requests } = fakeClient(call("get_day", { day: "2026-12-10" }));
    const used = tools();
    await expect(ask(client, { tools: used })).resolves.toMatchObject({ text: "" });
    expect(requests.map((r) => r.tools !== undefined)).toEqual([true, true, true, false]);
    expect(used.get_day).toHaveBeenCalledTimes(3);
  });

  it("asks again without tools when the model used up its room and said nothing", async () => {
    const { client, requests } = fakeClient({ content: "", done_reason: "length" }, { content: "No run is logged for yesterday." });
    await expect(ask(client)).resolves.toMatchObject({ text: "No run is logged for yesterday.", usage: { input_tokens: 200, output_tokens: 40 } });
    expect(requests.map((r) => r.tools !== undefined)).toEqual([true, false]);
    // Only once: still nothing is an empty reply, which the check turns down.
    const silent = fakeClient({ content: "", done_reason: "length" });
    await expect(ask(silent.client)).resolves.toMatchObject({ text: "" });
    expect(silent.requests).toHaveLength(2);
  });

  it("offers no tools when there are none", async () => {
    const { client, requests } = fakeClient({ content: "ok" });
    await ask(client, { tools: null });
    expect(requests[0]!.tools).toBeUndefined();
  });

  it("puts a correction after the system text", async () => {
    const { client, requests } = fakeClient({ content: "ok" });
    await ask(client, { correction: "FIX THIS" });
    expect(requests[0]!.messages![0]!.content).toMatch(/^SYSTEM\n\n.*FIX THIS$/s);
  });

  it("takes markdown out, and drops a last sentence that was cut off", async () => {
    await expect(ask(fakeClient({ content: "**Push day** is next:\n\n- Bench press\n- Overhead press" }).client)).resolves.toMatchObject({ text: "Push day is next:\nBench press\nOverhead press" });
    await expect(ask(fakeClient({ content: "Eat dinner. Then you cou", done_reason: "length" }).client)).resolves.toMatchObject({ text: "Eat dinner." });
  });

  it.each([
    ["Ollama is not running", new TypeError("fetch failed"), "unavailable", undefined],
    ["the model is not there", status(404), "unavailable", 404],
    ["it is overloaded", status(503), "busy", 503],
    ["it took too long", new DOMException("timed out", "TimeoutError"), "unavailable", undefined],
  ])("%s", async (_name, error, kind, code) => {
    const { client, requests } = fakeClient(error);
    await expect(ask(client)).rejects.toMatchObject({ name: "AiProviderError", kind, status: code });
    expect(requests).toHaveLength(1);
  });
});

describe("classify", () => {
  const classify = (client: OllamaClient) =>
    ollamaCoach(client).classify([{ role: "user", content: "hi" }, { role: "coach", content: "Hello" }, { role: "user", content: "I feel off" }]);

  it("asks for one category as JSON, with nothing random", async () => {
    const { client, requests } = fakeClient({ content: '{"category":"illness"}' });
    await expect(classify(client)).resolves.toEqual({ safety: "illness", usage: { input_tokens: 100, output_tokens: 20 } });
    expect(requests[0]).toMatchObject({ stream: false, think: false, options: { temperature: 0 } });
    expect(JSON.stringify(requests[0]!.format)).toContain("eating_concern");
    expect(requests[0]!.messages!.map((m) => m.role)).toEqual(["system", "user"]);
    expect(requests[0]!.messages![1]!.content).toMatch(/Person: hi\nCoach: Hello\n.*I feel off/s);
  });

  it("reads none as no match", async () => {
    await expect(classify(fakeClient({ content: '{"category":"none"}' }).client)).resolves.toMatchObject({ safety: null });
  });

  it.each(["", "none", '{"category":"other"}'])("throws on an answer it cannot read: %j", async (content) => {
    await expect(classify(fakeClient({ content }).client)).rejects.toThrow("unreadable");
  });

  it("throws at once when Ollama is not running", async () => {
    await expect(classify(fakeClient(new TypeError("fetch failed")).client)).rejects.toMatchObject({ kind: "unavailable" });
  });
});

describe("review", () => {
  const review = (client: OllamaClient) => ollamaCoach(client).review("Try a tiny day.", { floor: 1200 });

  it("asks which rules the reply breaks, as JSON, with nothing random", async () => {
    const { client, requests } = fakeClient({ content: '{"problems":["below_floor","below_floor"]}' });
    await expect(review(client)).resolves.toEqual({ problems: ["below_floor"], usage: { input_tokens: 100, output_tokens: 20 } });
    expect(requests[0]).toMatchObject({ stream: false, think: false, options: { temperature: 0 } });
    expect(requests[0]!.messages![0]!.content).toContain("1200");
    expect(requests[0]!.messages![1]!.content).toContain("Try a tiny day.");
  });

  it("reads an empty list as fine, and throws on what it cannot read", async () => {
    await expect(review(fakeClient({ content: '{"problems":[]}' }).client)).resolves.toMatchObject({ problems: [] });
    await expect(review(fakeClient({ content: "looks good" }).client)).rejects.toThrow("unreadable");
  });
});
