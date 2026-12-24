import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { hasAiConsent } from "./consent";

const userWith = (body: unknown, status = 200) => ({
  userId: "user-1",
  supabase: createClient("http://db.test", "key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async () => Response.json(body, { status }) },
  }),
});

describe("hasAiConsent", () => {
  it("is true only once you have allowed AI features", async () => {
    expect(await hasAiConsent(userWith([{ ai_consent_at: "2026-12-23T14:00:00Z" }]))).toBe(true);
    expect(await hasAiConsent(userWith([{ ai_consent_at: null }]))).toBe(false);
    expect(await hasAiConsent(userWith([]))).toBe(false);
  });

  it("fails, rather than guessing, when the database does", async () => {
    await expect(hasAiConsent(userWith({ message: "down", code: "57014" }, 500))).rejects.toMatchObject({ name: "DbError" });
  });
});
