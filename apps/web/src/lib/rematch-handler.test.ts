import { describe, expect, it, vi } from "vitest";
import { AiProviderError, type RerankResult } from "@hh/ai";
import { candidate } from "@hh/shared/src/test-fixtures";
import type { AuthedUser } from "@/lib/auth";
import { handleRematch, type RematchDeps } from "./rematch-handler";

const user = { userId: "user-1", supabase: {} } as unknown as AuthedUser;
const body = { name: "Milk", detail: "fat free skim", brand: null, quantity: 1, unit: "glass", grams: 244, search_terms: ["milk fat free"] };
const skim = candidate({ id: "milk-skim", name: "Milk", detail: "fat free (skim)", kcal_per_100: 34, score: 0.95 });
const evaporated = candidate({ id: "milk-evap", name: "Milk", detail: "evaporated, fat free (skim)", kcal_per_100: 78, score: 0.92 });
const reranked: RerankResult = { picks: ["milk-skim"], model: "gemini-3.5-flash-lite", usage: { input_tokens: 300, output_tokens: 10 } };

function deps(overrides: Partial<RematchDeps> = {}): RematchDeps {
  return {
    authenticate: vi.fn().mockResolvedValue(user),
    recordUsage: vi.fn().mockResolvedValue(undefined),
    match: vi.fn().mockResolvedValue([[skim, evaporated]]),
    rerank: vi.fn().mockResolvedValue(reranked),
    ...overrides,
  };
}

function post(value: unknown): Request {
  return new Request("http://localhost/api/rematch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof value === "string" ? value : JSON.stringify(value),
  });
}

describe("handleRematch", () => {
  it("returns 401 when the caller is not signed in, without matching", async () => {
    const d = deps({ authenticate: vi.fn().mockResolvedValue(null) });
    const response = await handleRematch(post(body), d);
    expect(response.status).toBe(401);
    expect(d.match).not.toHaveBeenCalled();
    expect(d.rerank).not.toHaveBeenCalled();
  });

  it("returns 400 for a body that is not JSON or not one item", async () => {
    expect((await handleRematch(post("not json"), deps())).status).toBe(400);
    const response = await handleRematch(post({ ...body, search_terms: [] }), deps());
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_request" });
  });

  it("matches 10 candidates as the user, returns the AI's pick, and records the re-rank's usage", async () => {
    const d = deps();
    const response = await handleRematch(post(body), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ candidates: [skim, evaporated], pick: "milk-skim", reranked: true });
    expect(d.match).toHaveBeenCalledWith(user, [["milk fat free"]], 10);
    expect(d.rerank).toHaveBeenCalledWith([
      { name: "Milk", detail: "fat free skim", brand: null, quantity: 1, unit: "glass", grams: 244, candidates: [skim, evaporated] },
    ]);
    expect(d.recordUsage).toHaveBeenCalledWith(user, expect.objectContaining({ route: "rerank", model: "gemini-3.5-flash-lite", input_tokens: 300, output_tokens: 10 }));
  });

  it("passes on the AI's none as a null pick", async () => {
    const d = deps({ rerank: vi.fn().mockResolvedValue({ ...reranked, picks: [null] }) });
    expect(await (await handleRematch(post(body), d)).json()).toMatchObject({ pick: null, reranked: true });
  });

  it("returns the candidates unranked when the re-rank fails", async () => {
    const d = deps({ rerank: vi.fn().mockRejectedValue(new AiProviderError("unavailable", 503)) });
    const response = await handleRematch(post(body), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ candidates: [skim, evaporated], pick: null, reranked: false });
    expect(d.recordUsage).not.toHaveBeenCalled();
  });

  it("makes no AI call when nothing matches", async () => {
    const d = deps({ match: vi.fn().mockResolvedValue([[]]) });
    expect(await (await handleRematch(post(body), d)).json()).toEqual({ candidates: [], pick: null, reranked: false });
    expect(d.rerank).not.toHaveBeenCalled();
  });

  it("returns 502 when the database lookup fails", async () => {
    const d = deps({ match: vi.fn().mockRejectedValue(new Error("db down")) });
    const response = await handleRematch(post(body), d);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "match_failed" });
    expect(d.rerank).not.toHaveBeenCalled();
  });
});
