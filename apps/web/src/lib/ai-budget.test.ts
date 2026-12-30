import { AiProviderError, CaptureFailedError } from "@hh/ai";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  budgetRefusal,
  callWithinBudget,
  DailyBudgetError,
  DEFAULT_DAILY_CALLS,
  dailyCallLimit,
  fillUsage,
  reserveCall,
} from "./ai-budget";

/** A user whose database answers every request with `body`. */
function userWith(body: unknown, status = 200) {
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    void url;
    void init;
    return Response.json(body, { status });
  });
  const supabase = createClient("http://db.test", "key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
  const sent = () => {
    const [url, init] = fetch.mock.calls[0]!;
    return { path: new URL(String(url)).pathname, body: JSON.parse(String(init?.body)) as unknown };
  };
  return { user: { userId: "user-1", supabase }, sent };
}

const spent = { model: "gemini-3.5-flash-lite", usage: { input_tokens: 1465, output_tokens: 132 } };

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("dailyCallLimit", () => {
  it("is the number set, where 0 turns the AI off", () => {
    expect(dailyCallLimit("25")).toBe(25);
    expect(dailyCallLimit(" 0 ")).toBe(0);
  });

  it("stays inside what the database takes, so a huge number does not stop every call", () => {
    expect(dailyCallLimit("99999999999")).toBe(2_147_483_647);
  });

  it.each([undefined, "", "  ", "lots", "-1", "2.5"])("is the default for %j", (value) => {
    expect(dailyCallLimit(value)).toBe(DEFAULT_DAILY_CALLS);
  });
});

describe("reserveCall", () => {
  it("sends the server's own limit, and returns the call's id or null", async () => {
    vi.stubEnv("AI_DAILY_CALLS", "3");
    const { user, sent } = userWith(41);
    expect(await reserveCall(user, "capture", "some-model")).toBe(41);
    expect(sent()).toEqual({ path: "/rest/v1/rpc/reserve_ai_call", body: { p_route: "capture", p_model: "some-model", p_limit: 3 } });
    expect(await reserveCall(userWith(null).user, "capture", "some-model")).toBeNull();
  });

  it("fails, rather than guessing, when the database does", async () => {
    await expect(reserveCall(userWith({ message: "down", code: "57014" }, 500).user, "capture", "m")).rejects.toMatchObject({ name: "DbError" });
  });
});

describe("fillUsage", () => {
  it("fills in the tokens and list-price cost of one call", async () => {
    const { user, sent } = userWith(true);
    await fillUsage(user, 41, { model: "m", input_tokens: 5, output_tokens: 6, cache_read_tokens: 7, cost_usd: null });
    expect(sent()).toEqual({
      path: "/rest/v1/rpc/fill_ai_call",
      body: { p_id: 41, p_model: "m", p_input_tokens: 5, p_output_tokens: 6, p_cache_read_tokens: 7, p_cost_usd: null },
    });
  });
});

describe("callWithinBudget", () => {
  const { user } = userWith(null);
  const deps = (reserve = vi.fn().mockResolvedValue(41)) => ({
    reserveCall: reserve,
    fillUsage: vi.fn().mockResolvedValue(undefined),
  });

  it("counts the call before it is made", async () => {
    const order: string[] = [];
    const d = deps(vi.fn(async () => (order.push("reserved"), 41)));
    const result = await callWithinBudget(d, user, "label", async () => (order.push("called"), spent));
    expect(order).toEqual(["reserved", "called"]);
    expect(result).toBe(spent);
    expect(d.reserveCall).toHaveBeenCalledWith(user, "label");
    expect(d.fillUsage).toHaveBeenCalledWith(user, 41, {
      model: "gemini-3.5-flash-lite",
      input_tokens: 1465,
      output_tokens: 132,
      cache_read_tokens: 0,
      cost_usd: 0.0007695,
    });
  });

  it.each([
    ["over", vi.fn().mockResolvedValue(null)],
    ["unknown", vi.fn().mockRejectedValue(new Error("db down"))],
  ])("makes no call when the budget is %s", async (reason, reserve) => {
    const call = vi.fn();
    await expect(callWithinBudget(deps(reserve), user, "capture", call)).rejects.toMatchObject({ name: "DailyBudgetError", reason });
    expect(call).not.toHaveBeenCalled();
  });

  it("leaves a call that timed out counted, and passes its error on", async () => {
    const d = deps();
    const timeout = new AiProviderError("unavailable");
    await expect(callWithinBudget(d, user, "capture", () => Promise.reject(timeout))).rejects.toBe(timeout);
    expect(d.reserveCall).toHaveBeenCalledTimes(1);
    expect(d.fillUsage).not.toHaveBeenCalled();
  });

  it("fills in what an unusable answer used", async () => {
    const d = deps();
    const unusable = Object.assign(new CaptureFailedError("truncated"), { spent });
    await expect(callWithinBudget(d, user, "capture", () => Promise.reject(unusable))).rejects.toBe(unusable);
    expect(d.fillUsage).toHaveBeenCalledWith(user, 41, expect.objectContaining({ input_tokens: 1465 }));
  });

  it("keeps the answer when the tokens cannot be filled in", async () => {
    const d = { ...deps(), fillUsage: vi.fn().mockRejectedValue(new Error("jwt expired")) };
    expect(await callWithinBudget(d, user, "capture", async () => spent)).toBe(spent);
  });
});

describe("budgetRefusal", () => {
  it("tells a used-up budget from one that could not be read, and leaves other errors alone", async () => {
    const over = budgetRefusal(new DailyBudgetError("over"))!;
    expect([over.status, await over.json()]).toEqual([429, { error: "daily_limit" }]);
    const unknown = budgetRefusal(new DailyBudgetError("unknown"))!;
    expect([unknown.status, await unknown.json()]).toEqual([502, { error: "ai_unavailable" }]);
    expect(budgetRefusal(new Error("other"))).toBeNull();
  });
});
