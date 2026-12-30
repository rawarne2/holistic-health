import { describe, expect, it, vi } from "vitest";
import { AiProviderError, CaptureFailedError, RerankFailedError, type CaptureResult, type RerankResult } from "@hh/ai";
import type { CaptureDraft, ExerciseCandidate } from "@hh/shared";
import { candidate } from "@hh/shared/src/test-fixtures";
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

const reranked: RerankResult = { picks: ["apple"], model: "gemini-3.5-flash-lite", usage: { input_tokens: 400, output_tokens: 20 } };

function deps(overrides: Partial<CaptureDeps> = {}): CaptureDeps {
  return {
    authenticate: vi.fn().mockResolvedValue(user),
    parse: vi.fn().mockResolvedValue(result),
    recordUsage: vi.fn().mockResolvedValue(undefined),
    overBudget: vi.fn().mockResolvedValue(false),
    match: vi.fn().mockResolvedValue([[]]),
    matchExercises: vi.fn().mockResolvedValue([[]]),
    rerank: vi.fn().mockResolvedValue(reranked),
    storeCapture: vi.fn().mockResolvedValue("cap-1"),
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
    expect(await response.json()).toEqual({ draft: result.draft, matches: [[]], capture_id: "cap-1", picks: [null], exercise_matches: [] });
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

  it("returns 422 with the reason when the capture cannot be read, and counts the call", async () => {
    const d = deps({ parse: vi.fn().mockRejectedValue(Object.assign(new CaptureFailedError("incoherent"), { spent: { model: "gemini-3.5-flash-lite", usage: { input_tokens: 700, output_tokens: 9 } } })) });
    const response = await handleCapture(post({ text: "???" }), d);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "capture_failed", reason: "incoherent" });
    expect(d.recordUsage).toHaveBeenCalledWith(user, expect.objectContaining({ route: "capture", input_tokens: 700, output_tokens: 9 }));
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

  it("calls no AI once today's budget is used up", async () => {
    const d = deps({ overBudget: vi.fn().mockResolvedValue(true) });
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "daily_limit" });
    expect(d.parse).not.toHaveBeenCalled();
    expect(d.recordUsage).not.toHaveBeenCalled();
  });

  it("calls no AI when the budget cannot be read", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ overBudget: vi.fn().mockRejectedValue(new Error("db down")) });
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "ai_unavailable" });
    expect(d.parse).not.toHaveBeenCalled();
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

describe("matching and storing", () => {
  const apple = candidate({ id: "apple", name: "Apple", detail: "raw, with skin", kcal_per_100: 52 });
  const juice = candidate({ id: "juice", name: "Apple juice", detail: null, kcal_per_100: 46 });

  it("matches each meal item's search terms, 10 candidates each, and returns them", async () => {
    const d = deps({ match: vi.fn().mockResolvedValue([[apple]]) });
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(response.status).toBe(200);
    expect(d.match).toHaveBeenCalledWith(user, [["apple raw"]], 10);
    expect(await response.json()).toMatchObject({ matches: [[apple]], capture_id: "cap-1" });
  });

  it("asks the re-rank to pick among each item's candidates and returns its picks", async () => {
    const d = deps({ match: vi.fn().mockResolvedValue([[juice, apple]]) });
    const response = await handleCapture(post({ text: "an apple" }), d);
    const item = result.draft.meal!.items[0];
    expect(d.rerank).toHaveBeenCalledWith([
      { name: item.name, detail: item.detail, brand: item.brand, quantity: item.quantity, unit: item.unit, grams: item.grams, candidates: [juice, apple] },
    ]);
    expect(await response.json()).toMatchObject({ matches: [[juice, apple]], picks: ["apple"] });
  });

  it("records the re-rank's tokens and cost under its own route", async () => {
    const d = deps({ match: vi.fn().mockResolvedValue([[apple]]) });
    await handleCapture(post({ text: "an apple" }), d);
    expect(d.recordUsage).toHaveBeenCalledWith(user, {
      route: "rerank",
      model: "gemini-3.5-flash-lite",
      input_tokens: 400,
      output_tokens: 20,
      cache_read_tokens: 0,
      cost_usd: 0.00017,
    });
  });

  it("still returns the draft and matches, with null picks, when the re-rank fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ match: vi.fn().mockResolvedValue([[apple]]), rerank: vi.fn().mockRejectedValue(new RerankFailedError("unparseable")) });
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ draft: result.draft, matches: [[apple]], capture_id: "cap-1", picks: null, exercise_matches: [] });
    expect(spy).toHaveBeenCalled();
    expect(d.recordUsage).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("still returns the picks when recording the re-rank's usage fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const recordUsage = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("db down"));
    const d = deps({ match: vi.fn().mockResolvedValue([[apple]]), recordUsage });
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(await response.json()).toMatchObject({ picks: ["apple"] });
    spy.mockRestore();
  });

  it("skips the re-rank when no item has a candidate: every pick is null", async () => {
    const d = deps();
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(d.rerank).not.toHaveBeenCalled();
    expect(await response.json()).toMatchObject({ picks: [null] });
  });

  it("stores the re-rank's pick by marking the picked candidate in the stored matches", async () => {
    const d = deps({ match: vi.fn().mockResolvedValue([[juice, apple]]) });
    await handleCapture(post({ text: "an apple" }), d);
    expect(d.storeCapture).toHaveBeenCalledWith(user, expect.objectContaining({ matches: [[juice, { ...apple, picked: true }]] }));
  });

  it("stores the capture with the input, the model, the draft and the matches", async () => {
    const d = deps();
    await handleCapture(post({ text: "an apple", image: { media_type: "image/jpeg", data: "QUJD" } }), d);
    expect(d.storeCapture).toHaveBeenCalledWith(user, {
      input_text: "an apple",
      had_image: true,
      model: result.model,
      draft: result.draft,
      matches: [[]],
    });
  });

  it("still returns the draft, all estimates, when matching fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ match: vi.fn().mockRejectedValue(new Error("db down")) });
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ draft: result.draft, matches: [[]], picks: [null] });
    expect(d.rerank).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("returns a null capture id when storing fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ storeCapture: vi.fn().mockRejectedValue(new Error("db down")) });
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(await response.json()).toMatchObject({ capture_id: null });
    spy.mockRestore();
  });
});

describe("matching a workout capture", () => {
  const squat: ExerciseCandidate = { id: "squat", name: "Barbell squat", kind: "weight_reps", equipment: "barbell", body_part: "legs", main_muscle: "quads", secondary_muscles: ["glutes"], is_mine: false, score: 0.9 };
  const bench: ExerciseCandidate = { ...squat, id: "bench", name: "Bench press", body_part: "chest", main_muscle: "chest", secondary_muscles: [], score: 0.8 };
  const exercise = (name: string, equipment: string | null, search_terms: string[]) => ({
    name,
    search_terms,
    equipment,
    kind: "weight_reps" as const,
    main_muscle: null,
    secondary_muscles: [],
    sets: [],
  });
  const draft: CaptureDraft = {
    kind: "workout",
    meal: null,
    workout: { exercises: [exercise("Squat", "barbell", ["barbell squat", "squat"]), exercise("Bench", null, ["bench press"])] },
    question: null,
  };
  const workout = { ...result, draft };

  it("matches every exercise's terms and equipment once, 10 candidates each, and returns them", async () => {
    const d = deps({ parse: vi.fn().mockResolvedValue(workout), matchExercises: vi.fn().mockResolvedValue([[squat], [bench]]) });
    const response = await handleCapture(post({ text: "squats and bench" }), d);
    expect(response.status).toBe(200);
    expect(d.matchExercises).toHaveBeenCalledTimes(1);
    expect(d.matchExercises).toHaveBeenCalledWith(
      user,
      [
        { search_terms: ["barbell squat", "squat"], equipment: "barbell" },
        { search_terms: ["bench press"], equipment: null },
      ],
      10,
    );
    expect(await response.json()).toEqual({ draft, matches: [], capture_id: "cap-1", picks: [], exercise_matches: [[squat], [bench]] });
  });

  it("does not match foods or re-rank", async () => {
    const d = deps({ parse: vi.fn().mockResolvedValue(workout), matchExercises: vi.fn().mockResolvedValue([[squat], [bench]]) });
    await handleCapture(post({ text: "squats and bench" }), d);
    expect(d.match).not.toHaveBeenCalled();
    expect(d.rerank).not.toHaveBeenCalled();
    expect(d.recordUsage).toHaveBeenCalledTimes(1);
  });

  it("stores the exercise candidates as the capture's matches", async () => {
    const d = deps({ parse: vi.fn().mockResolvedValue(workout), matchExercises: vi.fn().mockResolvedValue([[squat], [bench]]) });
    await handleCapture(post({ text: "squats and bench" }), d);
    expect(d.storeCapture).toHaveBeenCalledWith(user, expect.objectContaining({ draft, matches: [[squat], [bench]] }));
  });

  it("still returns the draft, with an empty list per exercise, when matching fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ parse: vi.fn().mockResolvedValue(workout), matchExercises: vi.fn().mockRejectedValue(new Error("db down")) });
    const response = await handleCapture(post({ text: "squats and bench" }), d);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ draft, exercise_matches: [[], []], capture_id: "cap-1" });
    expect(d.storeCapture).toHaveBeenCalledWith(user, expect.objectContaining({ matches: [[], []] }));
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("returns no exercise matches for a meal", async () => {
    const d = deps();
    const response = await handleCapture(post({ text: "an apple" }), d);
    expect(d.matchExercises).not.toHaveBeenCalled();
    expect(await response.json()).toMatchObject({ exercise_matches: [] });
  });
});
