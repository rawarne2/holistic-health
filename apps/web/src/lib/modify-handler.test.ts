import { describe, expect, it, vi } from "vitest";
import { AiProviderError, ModifyFailedError, type ModifyResult, type RerankResult } from "@hh/ai";
import type { MealItemDraft } from "@hh/shared";
import { candidate } from "@hh/shared/src/test-fixtures";
import type { AuthedUser } from "@/lib/auth";
import { handleModifyItem, type ModifyDeps } from "./modify-handler";

const user = { userId: "user-1", supabase: {} } as unknown as AuthedUser;
const body = {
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
const draft: MealItemDraft = {
  name: "Oatmeal",
  detail: "made with whole milk",
  brand: null,
  search_terms: ["oatmeal cooked with whole milk", "oatmeal cooked"],
  quantity: 1,
  unit: "large bowl",
  grams: 360,
  confidence: "medium",
  packaged: false,
  estimate_per_100: { kcal: 110, protein_g: 4.5, carbs_g: 14, fat_g: 4 },
  question: null,
};
const modified: ModifyResult = { draft, model: "gemini-3.5-flash-lite", usage: { input_tokens: 500, output_tokens: 120 } };
const withMilk = candidate({ id: "oats-milk", name: "Oatmeal", detail: "cooked with milk", kcal_per_100: 105, score: 0.9 });
const plainOats = candidate({ id: "oats-water", name: "Oatmeal", detail: "cooked with water", kcal_per_100: 71, score: 0.85 });
const reranked: RerankResult = { picks: ["oats-milk"], model: "gemini-3.5-flash-lite", usage: { input_tokens: 300, output_tokens: 10 } };

function deps(overrides: Partial<ModifyDeps> = {}): ModifyDeps {
  return {
    authenticate: vi.fn().mockResolvedValue(user),
    reserveCall: vi.fn().mockResolvedValue(7),
    fillUsage: vi.fn().mockResolvedValue(undefined),
    modify: vi.fn().mockResolvedValue(modified),
    match: vi.fn().mockResolvedValue([[withMilk, plainOats]]),
    rerank: vi.fn().mockResolvedValue(reranked),
    ...overrides,
  };
}

function post(value: unknown): Request {
  return new Request("http://localhost/api/modify-item", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof value === "string" ? value : JSON.stringify(value),
  });
}

describe("handleModifyItem", () => {
  it("returns 401 when the caller is not signed in, without calling the AI", async () => {
    const d = deps({ authenticate: vi.fn().mockResolvedValue(null) });
    expect((await handleModifyItem(post(body), d)).status).toBe(401);
    expect(d.modify).not.toHaveBeenCalled();
  });

  it("returns 400 for a body that is not JSON or has no instruction", async () => {
    expect((await handleModifyItem(post("not json"), deps())).status).toBe(400);
    const d = deps();
    const response = await handleModifyItem(post({ ...body, instruction: " " }), d);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_request" });
    expect(d.modify).not.toHaveBeenCalled();
  });

  it("revises the item, re-matches it like an answer, and records both AI calls", async () => {
    const d = deps();
    const response = await handleModifyItem(post(body), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ draft, candidates: [withMilk, plainOats], pick: "oats-milk", reranked: true });
    expect(d.modify).toHaveBeenCalledWith(body);
    expect(d.match).toHaveBeenCalledWith(user, [draft.search_terms], 10);
    expect(d.rerank).toHaveBeenCalledWith([
      { name: "Oatmeal", detail: "made with whole milk", brand: null, quantity: 1, unit: "large bowl", grams: 360, candidates: [withMilk, plainOats] },
    ]);
    expect(d.fillUsage).toHaveBeenCalledWith(user, 7, expect.objectContaining({ model: "gemini-3.5-flash-lite", input_tokens: 500, output_tokens: 120 }));
    expect(d.fillUsage).toHaveBeenCalledWith(user, 7, expect.objectContaining({ input_tokens: 300, output_tokens: 10 }));
    expect(vi.mocked(d.reserveCall).mock.calls.map(([, route]) => route)).toEqual(["modify", "rerank"]);
  });

  it.each([
    ["the model's answer is unusable", new ModifyFailedError("unparseable")],
    ["the AI service is down", new AiProviderError("unavailable", 503)],
  ])("returns 502 when %s, without matching or recording usage", async (_, error) => {
    const d = deps({ modify: vi.fn().mockRejectedValue(error) });
    const response = await handleModifyItem(post(body), d);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "modify_failed" });
    expect(d.match).not.toHaveBeenCalled();
    expect(d.fillUsage).not.toHaveBeenCalled();
  });

  it("calls no AI once today's budget is used up", async () => {
    const d = deps({ reserveCall: vi.fn().mockResolvedValue(null) });
    const response = await handleModifyItem(post(body), d);
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "daily_limit" });
    expect(d.modify).not.toHaveBeenCalled();
    expect(d.fillUsage).not.toHaveBeenCalled();
  });

  it("calls no AI when the call cannot be counted", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ reserveCall: vi.fn().mockRejectedValue(new Error("db down")) });
    const response = await handleModifyItem(post(body), d);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "ai_unavailable" });
    expect(d.modify).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("counts a call whose answer was unusable", async () => {
    const d = deps({ modify: vi.fn().mockRejectedValue(Object.assign(new ModifyFailedError("unparseable"), { spent: { model: "gemini-3.5-flash-lite", usage: { input_tokens: 700, output_tokens: 9 } } })) });
    expect((await handleModifyItem(post(body), d)).status).toBe(502);
    expect(d.fillUsage).toHaveBeenCalledWith(user, 7, expect.objectContaining({ input_tokens: 700, output_tokens: 9 }));
  });

  it("returns 429 when the AI service is busy", async () => {
    const d = deps({ modify: vi.fn().mockRejectedValue(new AiProviderError("busy", 429)) });
    const response = await handleModifyItem(post(body), d);
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "busy" });
  });

  it("returns the revised item and its candidates unranked when the re-rank fails", async () => {
    const d = deps({ rerank: vi.fn().mockRejectedValue(new AiProviderError("unavailable", 503)) });
    const response = await handleModifyItem(post(body), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ draft, candidates: [withMilk, plainOats], pick: null, reranked: false });
    expect(d.fillUsage).toHaveBeenCalledTimes(1);
    expect(d.fillUsage).toHaveBeenCalledWith(user, 7, expect.objectContaining({ input_tokens: 500 }));
  });

  it("makes no re-rank call when nothing matches", async () => {
    const d = deps({ match: vi.fn().mockResolvedValue([[]]) });
    expect(await (await handleModifyItem(post(body), d)).json()).toEqual({ draft, candidates: [], pick: null, reranked: false });
    expect(d.rerank).not.toHaveBeenCalled();
  });

  it("returns 502 when the database lookup fails", async () => {
    const d = deps({ match: vi.fn().mockRejectedValue(new Error("db down")) });
    const response = await handleModifyItem(post(body), d);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "match_failed" });
    expect(d.rerank).not.toHaveBeenCalled();
  });
});
