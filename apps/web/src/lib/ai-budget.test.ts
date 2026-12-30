import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DAILY_CALLS, dailyCallLimit, overDailyBudget } from "./ai-budget";

const now = new Date("2026-12-30T12:00:00Z");

/** A user whose usage count is `count`, or whose database answers with `status`. */
function userWith(count: number, status = 200) {
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    void url;
    void init;
    return new Response(null, { status, headers: status === 200 ? { "content-range": `*/${count}` } : {} });
  });
  const supabase = createClient("http://db.test", "key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
  return { user: { userId: "user-1", supabase }, fetch };
}

afterEach(() => vi.unstubAllEnvs());

describe("dailyCallLimit", () => {
  it("is the number set, where 0 turns the AI off", () => {
    expect(dailyCallLimit("25")).toBe(25);
    expect(dailyCallLimit(" 0 ")).toBe(0);
  });

  it.each([undefined, "", "  ", "lots", "-1", "2.5"])("is the default for %j", (value) => {
    expect(dailyCallLimit(value)).toBe(DEFAULT_DAILY_CALLS);
  });
});

describe("overDailyBudget", () => {
  it("allows the last call under the limit, and stops at the limit", async () => {
    vi.stubEnv("AI_DAILY_CALLS", "3");
    expect(await overDailyBudget(userWith(2).user, now)).toBe(false);
    expect(await overDailyBudget(userWith(3).user, now)).toBe(true);
  });

  it("counts your own calls of the last 24 hours, and never the coach's", async () => {
    const { user, fetch } = userWith(0);
    await overDailyBudget(user, now);
    const url = new URL(String(fetch.mock.calls[0]![0]));
    expect(url.pathname).toBe("/rest/v1/ai_usage");
    expect(url.searchParams.get("user_id")).toBe("eq.user-1");
    expect(url.searchParams.get("created_at")).toBe("gte.2026-12-29T12:00:00.000Z");
    expect(url.searchParams.get("route")).toBe("in.(capture,label,modify,rerank)");
    expect(fetch.mock.calls[0]![1]?.method).toBe("HEAD");
  });

  it("fails, rather than guessing, when the count cannot be read", async () => {
    await expect(overDailyBudget(userWith(0, 500).user, now)).rejects.toMatchObject({ name: "DbError" });
  });
});
