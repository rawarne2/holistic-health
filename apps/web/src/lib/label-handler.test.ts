import { describe, expect, it, vi } from "vitest";
import { AiProviderError, LabelFailedError, type LabelResult } from "@hh/ai";
import type { AuthedUser } from "@/lib/auth";
import { handleLabel, type LabelDeps } from "./label-handler";

const user = { userId: "user-1", supabase: {} } as unknown as AuthedUser;
const photo = { media_type: "image/jpeg", data: "TEFCRUw=" };
const result: LabelResult = {
  draft: {
    is_nutrition_label: true,
    product_name: null,
    brand: null,
    serving_label: "2/3 cup",
    serving_amount: 55,
    serving_unit: "g",
    sold_state: null,
    servings_per_container: 18,
    kcal: 260,
    protein_g: 6,
    carbs_g: 36,
    fat_g: 11,
    sat_fat_g: 1,
    fiber_g: 4,
    sugar_g: 12,
    sodium_mg: 95,
  },
  model: "gemini-3.5-flash-lite",
  usage: { input_tokens: 1465, output_tokens: 132 },
};

function deps(overrides: Partial<LabelDeps> = {}): LabelDeps {
  return {
    authenticate: vi.fn().mockResolvedValue(user),
    read: vi.fn().mockResolvedValue(result),
    recordUsage: vi.fn().mockResolvedValue(undefined),
    overBudget: vi.fn().mockResolvedValue(false),
    ...overrides,
  };
}

function post(body: unknown): Request {
  return new Request("http://localhost/api/label", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("handleLabel", () => {
  it("returns 401 when the caller is not signed in", async () => {
    const d = deps({ authenticate: vi.fn().mockResolvedValue(null) });
    expect((await handleLabel(post({ label: photo }), d)).status).toBe(401);
    expect(d.read).not.toHaveBeenCalled();
  });

  it("returns 400 when there is no label photo", async () => {
    const response = await handleLabel(post({ front: photo }), deps());
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_request" });
  });

  it("returns the draft and records usage under the label route", async () => {
    const d = deps();
    const response = await handleLabel(post({ label: photo, front: photo }), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ draft: result.draft });
    expect(d.read).toHaveBeenCalledWith({ label: photo, front: photo });
    expect(d.recordUsage).toHaveBeenCalledWith(user, {
      route: "label",
      model: "gemini-3.5-flash-lite",
      input_tokens: 1465,
      output_tokens: 132,
      cache_read_tokens: 0,
      cost_usd: 0.0007695,
    });
  });

  it("returns 422 with the reason when the photo is not a label, and counts the call", async () => {
    const d = deps({ read: vi.fn().mockRejectedValue(Object.assign(new LabelFailedError("not_a_label"), { spent: { model: "gemini-3.5-flash-lite", usage: { input_tokens: 700, output_tokens: 9 } } })) });
    const response = await handleLabel(post({ label: photo }), d);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "label_failed", reason: "not_a_label" });
    expect(d.recordUsage).toHaveBeenCalledWith(user, expect.objectContaining({ route: "label", input_tokens: 700, output_tokens: 9 }));
  });

  it("calls no AI once today's budget is used up", async () => {
    const d = deps({ overBudget: vi.fn().mockResolvedValue(true) });
    const response = await handleLabel(post({ label: photo }), d);
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "daily_limit" });
    expect(d.read).not.toHaveBeenCalled();
    expect(d.recordUsage).not.toHaveBeenCalled();
  });

  it("calls no AI when the budget cannot be read", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ overBudget: vi.fn().mockRejectedValue(new Error("db down")) });
    const response = await handleLabel(post({ label: photo }), d);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "ai_unavailable" });
    expect(d.read).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("returns 429 when the AI is busy", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handleLabel(post({ label: photo }), deps({ read: vi.fn().mockRejectedValue(new AiProviderError("busy")) }));
    expect(response.status).toBe(429);
    spy.mockRestore();
  });

  it("still returns the draft when recording usage fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handleLabel(post({ label: photo }), deps({ recordUsage: vi.fn().mockRejectedValue(new Error("db down")) }));
    expect(response.status).toBe(200);
    spy.mockRestore();
  });
});
