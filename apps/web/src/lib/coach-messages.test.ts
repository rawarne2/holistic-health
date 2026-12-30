import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { AuthedUser } from "@/lib/auth";
import { coachMessages } from "./coach-messages";

const ID = "11111111-1111-4111-8111-111111111111";
const AT = "2026-12-23T14:00:00.000Z";

/** The store on a client that answers every request with `body`, and what it was asked. */
function store(body: unknown, status = 200) {
  const requests: { method: string; url: URL; body: unknown }[] = [];
  const supabase = createClient("http://db.test", "key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        requests.push({
          method: init?.method ?? "GET",
          url: new URL(input instanceof Request ? input.url : input),
          body: init?.body ? JSON.parse(init.body as string) : null,
        });
        return Response.json(body, { status });
      },
    },
  });
  const user: AuthedUser = { userId: "user-1", supabase };
  return { user, requests };
}

const row = { id: ID, role: "user", content: "Hi", status: "done", reply_to: null, created_at: AT, updated_at: AT };
const reply = { ...row, id: "r", role: "coach", content: "", status: "pending", reply_to: ID };

describe("coachMessages", () => {
  it("finds a message and its reply together", async () => {
    const db = store([reply, row]);
    expect(await coachMessages.find(db.user, ID)).toMatchObject({ message: { content: "Hi" }, reply: { id: "r", status: "pending" } });
    expect(await coachMessages.find(store([]).user, ID)).toEqual({ message: null, reply: null });
  });

  it("saves a message and its pending reply in one request, the reply just after", async () => {
    const db = store(null, 201);
    expect(await coachMessages.add(db.user, { id: ID, text: "Hi" }, "r", AT)).toBe(true);
    expect(db.requests).toHaveLength(1);
    expect(db.requests[0]!.body).toEqual([
      { id: ID, role: "user", content: "Hi", status: "done", reply_to: null, created_at: AT, updated_at: AT },
      { id: "r", role: "coach", content: "", status: "pending", reply_to: ID, created_at: "2026-12-23T14:00:00.001Z", updated_at: AT },
    ]);
  });

  it("says false when another request saved the same one first, and throws on any other failure", async () => {
    expect(await coachMessages.add(store({ message: "duplicate", code: "23505" }, 409).user, { id: ID, text: "Hi" }, "r", AT)).toBe(false);
    await expect(coachMessages.add(store({ message: "no", code: "42501" }, 403).user, { id: ID, text: "Hi" }, "r", AT)).rejects.toMatchObject({ code: "42501" });
  });

  it("claims a reply for another try only as it was last seen", async () => {
    const db = store([{ id: "r" }]);
    const seen = { id: "r", status: "failed" as const, updated_at: "2026-12-23T13:00:00.123456+00:00" };
    expect(await coachMessages.claim(db.user, seen, AT)).toBe(true);
    const { url, method, body } = db.requests[0]!;
    expect(method).toBe("PATCH");
    expect(url.searchParams.get("status")).toBe("eq.failed");
    expect(url.searchParams.get("updated_at")).toBe("eq.2026-12-23T13:00:00.123456+00:00");
    expect(body).toEqual({ status: "pending", content: "", safety: null, updated_at: AT });
    expect(await coachMessages.claim(store([]).user, seen, AT)).toBe(false);
    // Another reply is pending: the database allows one.
    expect(await coachMessages.claim(store({ message: "duplicate", code: "23505" }, 409).user, seen, AT)).toBe(false);
    await expect(coachMessages.claim(store({ message: "no", code: "42501" }, 403).user, seen, AT)).rejects.toMatchObject({ code: "42501" });
  });

  it("fails the lost replies to other messages, and only those", async () => {
    const db = store(null);
    await coachMessages.failLost(db.user, ID, "2026-12-23T13:57:00.000Z", AT);
    const { url, method, body } = db.requests[0]!;
    expect(method).toBe("PATCH");
    expect(url.searchParams.get("status")).toBe("eq.pending");
    expect(url.searchParams.get("reply_to")).toBe(`neq.${ID}`);
    expect(url.searchParams.get("updated_at")).toBe("lte.2026-12-23T13:57:00.000Z");
    expect(body).toEqual({ status: "failed", updated_at: AT });
  });

  it("fills in a reply only while this attempt is the current one", async () => {
    const db = store([{ id: "r" }]);
    const outcome = { status: "done" as const, content: "Hello", safety: null };
    expect(await coachMessages.finish(db.user, { replyId: "r", startedAt: AT }, outcome, "2026-12-23T14:00:09.000Z")).toBe(true);
    const { url, body } = db.requests[0]!;
    expect(url.searchParams.get("id")).toBe("eq.r");
    expect(url.searchParams.get("status")).toBe("eq.pending");
    expect(url.searchParams.get("updated_at")).toBe(`eq.${AT}`);
    expect(body).toEqual({ ...outcome, updated_at: "2026-12-23T14:00:09.000Z" });
    expect(await coachMessages.finish(store([]).user, { replyId: "r", startedAt: AT }, outcome, AT)).toBe(false);
  });

  it("gives the finished messages before this one, oldest first", async () => {
    const db = store([{ role: "coach", content: "Hi there" }, { role: "user", content: "Hi" }]);
    expect(await coachMessages.before(db.user, AT, 11)).toEqual([{ role: "user", content: "Hi" }, { role: "coach", content: "Hi there" }]);
    const { searchParams } = db.requests[0]!.url;
    expect(searchParams.get("status")).toBe("eq.done");
    expect(searchParams.get("created_at")).toBe(`lt.${AT}`);
    expect(searchParams.get("limit")).toBe("11");
    expect(searchParams.get("order")).toBe("created_at.desc");
  });

  it("looks for another message's fresh pending reply, and for a recent eating concern", async () => {
    const db = store([{ id: "r" }]);
    expect(await coachMessages.answeringOther(db.user, ID, AT)).toBe(true);
    expect(db.requests[0]!.url.searchParams.get("reply_to")).toBe(`neq.${ID}`);
    expect(await coachMessages.eatingConcernSince(db.user, AT)).toBe(true);
    expect(db.requests[1]!.url.pathname).toMatch(/coach_state$/);
    expect(db.requests[1]!.url.searchParams.get("eating_concern_at")).toBe(`gte.${AT}`);
    expect(await coachMessages.eatingConcernSince(store([]).user, AT)).toBe(false);
  });
});
