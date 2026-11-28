import { describe, expect, it, vi } from "vitest";
import { AiProviderError, CaptureFailedError, type CaptureResult } from "@hh/ai";
import type { AuthedUser } from "@/lib/auth";
import { handleCapture, type CaptureDeps } from "./capture-handler";

const user = { userId: "user-1", supabase: {} } as unknown as AuthedUser;
const result: CaptureResult = {
  draft: {
    kind: "meal",
    meal: { meal_type: "snack", items: [{ name: "Apple", detail: null, brand: null, search_terms: ["apple raw"], quantity: 1, unit: "medium", grams: 182, confidence: "high", packaged: false, estimate_per_100: { kcal: 52, protein_g: 0.3, carbs_g: 14, fat_g: 0.2 }, question: null }] },
    workout: null,
    question: null,
  },
  model: "gemini-3.8-flash",
  usage: { input_tokens: 1000, output_tokens: 500 },
};

function deps(overrides: Partial<CaptureDeps> = {}): CaptureDeps {
  return {
    authenticate: vi.fn().mockResolvedValue(user),
    parse: vi.fn().mockResolvedValue(result),
    recordUsage: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function post(body: unknown): Request {
  return new Request("http://localhost/api/capture", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("handleCapture", () => {
  it("returns 401 when the caller is not signed in", async () => {
    const d = deps({ authenticate: vi.fn().mockResolvedValue(null) });
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(response.status).toBe(401);
    expect(d.parse).not.toHaveBeenCalled();
  });

  it("returns 400 for a body that is not JSON", async () => {
    const response = await handleCapture(post("not json"), deps());
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_json" });
  });

  it("returns 400 when neither text nor image is sent", async () => {
    const response = await handleCapture(post({}), deps());
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_request" });
  });

  it("returns the draft and records usage with its cost", async () => {
    const d = deps();
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ draft: result.draft });
    expect(d.parse).toHaveBeenCalledWith({ text: "an apple" });
    expect(d.recordUsage).toHaveBeenCalledWith(user, {
      route: "capture",
      model: "gemini-3.8-flash",
      input_tokens: 1000,
      output_tokens: 500,
      cache_read_tokens: 0,
      cost_usd: 0.002625,
    });
  });

  it("returns 422 with the reason when the capture cannot be read", async () => {
    const d = deps({ parse: vi.fn().mockRejectedValue(new CaptureFailedError("incoherent")) });
    const response = await handleCapture(post({ text: "???" }), d);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "capture_failed", reason: "incoherent" });
    expect(d.recordUsage).not.toHaveBeenCalled();
  });

  it.each([
    ["busy", 429, "busy"],
    ["unavailable", 502, "ai_unavailable"],
  ] as const)("maps an AI provider that is %s to HTTP %i", async (kind, status, error) => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ parse: vi.fn().mockRejectedValue(new AiProviderError(kind)) });
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    spy.mockRestore();
  });

  it("still returns the draft when recording usage fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ recordUsage: vi.fn().mockRejectedValue(new Error("db down")) });
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(response.status).toBe(200);
    spy.mockRestore();
  });
});
