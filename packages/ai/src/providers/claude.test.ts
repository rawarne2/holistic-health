import { describe, expect, it, vi } from "vitest";
import type { CaptureDraft } from "@hh/shared";
import Anthropic from "@anthropic-ai/sdk";
import { CaptureFailedError, WORKOUT_MODE_HINT } from "../capture";
import type { RerankItem } from "../rerank";
import {
  CLAUDE_CAPTURE_MODEL as CAPTURE_MODEL,
  CLAUDE_MODIFY_MODEL,
  CLAUDE_RERANK_MODEL,
  modifyItemWithClaude,
  parseCaptureWithClaude as parseCapture,
  rerankWithClaude,
  type ClaudeCaptureClient as CaptureClient,
} from "./claude";

const mealDraft: CaptureDraft = {
  kind: "meal",
  meal: { meal_type: "breakfast", items: [{ name: "Banana", detail: null, brand: null, search_terms: ["banana raw"], quantity: 1, unit: "medium", grams: 118, confidence: "high", packaged: false, estimate_per_100: { kcal: 89, protein_g: 1.1, carbs_g: 22.8, fat_g: 0.3 }, question: null }] },
  workout: null,
  question: null,
};
const usage = { input_tokens: 1200, output_tokens: 300 };

function fakeClient(response: Record<string, unknown>) {
  const parse = vi.fn().mockResolvedValue(response);
  return { client: { beta: { messages: { parse } } } as unknown as CaptureClient, parse };
}

describe("parseCaptureWithClaude", () => {
  it("returns the draft, model, and usage on success", async () => {
    const { client } = fakeClient({ stop_reason: "end_turn", parsed_output: mealDraft, model: CAPTURE_MODEL, usage });
    await expect(parseCapture(client, { text: "a banana" })).resolves.toEqual({ draft: mealDraft, model: CAPTURE_MODEL, usage });
  });

  it("sends the image before the text and asks for high effort", async () => {
    const { client, parse } = fakeClient({ stop_reason: "end_turn", parsed_output: mealDraft, model: CAPTURE_MODEL, usage });
    await parseCapture(client, { text: "breakfast", image: { media_type: "image/jpeg", data: "QUJD" } });
    const request = parse.mock.calls[0][0];
    expect(request.model).toBe("claude-opus-5-5");
    expect(request.output_config.effort).toBe("high");
    expect(request.messages[0].content).toEqual([
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "QUJD" } },
      { type: "text", text: "breakfast" },
    ]);
  });

  it("adds the workout hint before the text in workout mode", async () => {
    const { client, parse } = fakeClient({ stop_reason: "end_turn", parsed_output: mealDraft, model: CAPTURE_MODEL, usage });
    await parseCapture(client, { text: "3x8 bench", mode: "workout" });
    expect(parse.mock.calls[0][0].messages[0].content).toEqual([{ type: "text", text: `${WORKOUT_MODE_HINT}\n\n3x8 bench` }]);
  });

  it("uses a default instruction when only an image is sent", async () => {
    const { client, parse } = fakeClient({ stop_reason: "end_turn", parsed_output: mealDraft, model: CAPTURE_MODEL, usage });
    await parseCapture(client, { image: { media_type: "image/png", data: "QUJD" } });
    expect(parse.mock.calls[0][0].messages[0].content[1]).toEqual({ type: "text", text: "Log what is in this photo." });
  });

  it.each([
    ["refusal", { stop_reason: "refusal", parsed_output: null }],
    ["truncated", { stop_reason: "max_tokens", parsed_output: null }],
    ["unparseable", { stop_reason: "end_turn", parsed_output: null }],
    ["incoherent", { stop_reason: "end_turn", parsed_output: { ...mealDraft, meal: null } }],
  ])("throws CaptureFailedError(%s)", async (reason, partial) => {
    const { client } = fakeClient({ model: CAPTURE_MODEL, usage, ...partial });
    await expect(parseCapture(client, { text: "x" })).rejects.toMatchObject({ name: "CaptureFailedError", reason, spent: { model: CAPTURE_MODEL, usage } });
    await expect(parseCapture(client, { text: "x" })).rejects.toBeInstanceOf(CaptureFailedError);
  });

  it.each([
    [Anthropic.RateLimitError, "busy"],
    [Anthropic.InternalServerError, "unavailable"],
  ])("turns %o into AiProviderError(%s)", async (ErrorClass, kind) => {
    const parse = vi.fn().mockRejectedValue(Object.create(ErrorClass.prototype));
    const client = { beta: { messages: { parse } } } as unknown as CaptureClient;
    await expect(parseCapture(client, { text: "x" })).rejects.toMatchObject({ name: "AiProviderError", kind });
  });
});

const rerankItems: RerankItem[] = [
  {
    name: "Bacon",
    detail: "cooked",
    brand: null,
    quantity: 3,
    unit: "slice",
    grams: 24,
    candidates: [
      { id: "meatless", name: "Bacon strip", detail: "meatless", brand: null, kcal_per_100: 310 },
      { id: "pork", name: "Pork", detail: "cured, bacon, cooked", brand: null, kcal_per_100: 541 },
    ],
  },
];

describe("rerankWithClaude", () => {
  const answer = { items: [{ item: 1, pick: 2 }] };

  it("returns one pick per item, the model, and usage", async () => {
    const { client } = fakeClient({ stop_reason: "end_turn", parsed_output: answer, model: CLAUDE_RERANK_MODEL, usage });
    await expect(rerankWithClaude(client, rerankItems)).resolves.toEqual({ picks: ["pork"], model: CLAUDE_RERANK_MODEL, usage });
  });

  it("sends the re-rank prompt at low effort", async () => {
    const { client, parse } = fakeClient({ stop_reason: "end_turn", parsed_output: answer, model: CLAUDE_RERANK_MODEL, usage });
    await rerankWithClaude(client, rerankItems);
    const request = parse.mock.calls[0][0];
    expect(request.model).toBe("claude-opus-5-5");
    expect(request.output_config.effort).toBe("low");
    expect(request.system).toContain("cooked");
    expect(request.messages[0].content[0].text).toContain('Item 1: "Bacon", cooked');
  });

  it.each([
    ["refusal", { stop_reason: "refusal", parsed_output: null }],
    ["truncated", { stop_reason: "max_tokens", parsed_output: null }],
    ["unparseable", { stop_reason: "end_turn", parsed_output: null }],
  ])("throws RerankFailedError(%s)", async (reason, partial) => {
    const { client } = fakeClient({ model: CLAUDE_RERANK_MODEL, usage, ...partial });
    await expect(rerankWithClaude(client, rerankItems)).rejects.toMatchObject({ name: "RerankFailedError", reason, spent: { model: CLAUDE_RERANK_MODEL, usage } });
  });

  it("turns a rate limit into AiProviderError(busy)", async () => {
    const parse = vi.fn().mockRejectedValue(Object.create(Anthropic.RateLimitError.prototype));
    const client = { beta: { messages: { parse } } } as unknown as CaptureClient;
    await expect(rerankWithClaude(client, rerankItems)).rejects.toMatchObject({ name: "AiProviderError", kind: "busy" });
  });
});

describe("modifyItemWithClaude", () => {
  const input = {
    name: "Oatmeal",
    detail: null,
    brand: null,
    quantity: 1,
    unit: "bowl",
    grams: 240,
    kcal: 168,
    protein_g: 6,
    carbs_g: 28.8,
    fat_g: 3.6,
    instruction: "it was a large bowl, made with whole milk",
  };
  const answer = {
    name: "Oatmeal",
    detail: "made with whole milk",
    brand: null,
    search_terms: ["oatmeal cooked with whole milk"],
    quantity: 1,
    unit: "large bowl",
    grams: 360,
    confidence: "medium",
    packaged: false,
    estimate_per_100: { kcal: 110, protein_g: 4.5, carbs_g: 14, fat_g: 4 },
  };

  it("returns the revised item with no question, the model, and usage", async () => {
    const { client } = fakeClient({ stop_reason: "end_turn", parsed_output: answer, model: CLAUDE_MODIFY_MODEL, usage });
    await expect(modifyItemWithClaude(client, input)).resolves.toEqual({ draft: { ...answer, question: null }, model: CLAUDE_MODIFY_MODEL, usage });
  });

  it("sends the modify prompt at medium effort", async () => {
    const { client, parse } = fakeClient({ stop_reason: "end_turn", parsed_output: answer, model: CLAUDE_MODIFY_MODEL, usage });
    await modifyItemWithClaude(client, input);
    const request = parse.mock.calls[0][0];
    expect(request.model).toBe("claude-opus-5-5");
    expect(request.output_config.effort).toBe("medium");
    expect(request.system).toContain("search_terms");
    expect(request.messages[0].content[0].text).toContain('The change: "it was a large bowl, made with whole milk"');
  });

  it.each([
    ["refusal", { stop_reason: "refusal", parsed_output: null }],
    ["truncated", { stop_reason: "max_tokens", parsed_output: null }],
    ["unparseable", { stop_reason: "end_turn", parsed_output: null }],
  ])("throws ModifyFailedError(%s)", async (reason, partial) => {
    const { client } = fakeClient({ model: CLAUDE_MODIFY_MODEL, usage, ...partial });
    await expect(modifyItemWithClaude(client, input)).rejects.toMatchObject({ name: "ModifyFailedError", reason, spent: { model: CLAUDE_MODIFY_MODEL, usage } });
  });

  it("turns a server error into AiProviderError(unavailable)", async () => {
    const parse = vi.fn().mockRejectedValue(Object.create(Anthropic.InternalServerError.prototype));
    const client = { beta: { messages: { parse } } } as unknown as CaptureClient;
    await expect(modifyItemWithClaude(client, input)).rejects.toMatchObject({ name: "AiProviderError", kind: "unavailable" });
  });
});
