import { AiProviderError, type CoachAnswer, type CoachTools } from "@hh/ai";
import { COACH_LIMITS, type CoachFacts, type CoachSafety } from "@hh/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthedUser } from "@/lib/auth";
import { handleCoach, type CoachDeps } from "./coach-handler";
import type { CoachMessages } from "./coach-messages";

const user = { userId: "user-1", supabase: {} } as unknown as AuthedUser;
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const START = Date.parse("2026-12-23T19:15:00.000Z");
const facts: CoachFacts = {
  today: "2026-12-23",
  weekday: "Wednesday",
  time: "14:15",
  targets: null,
  plan: { versions: [], changes: [] },
  days: [],
};
const tools: CoachTools = { get_day: async () => "", get_range: async () => "" };
const answer = (overrides: Partial<CoachAnswer> = {}): CoachAnswer => ({
  text: "You have 1,110 kcal left.",
  safety: null,
  eatingConcern: false,
  model: "gemma4:12b-mlx",
  usage: [
    { route: "coach_safety", usage: { input_tokens: 200, output_tokens: 5 } },
    { route: "coach", usage: { input_tokens: 1500, output_tokens: 60 } },
  ],
  fallback: false,
  ...overrides,
});

type Row = {
  id: string;
  role: "user" | "coach";
  content: string;
  status: "done" | "pending" | "failed";
  reply_to: string | null;
  safety: CoachSafety | null;
  created_at: string;
  updated_at: string;
};

/** `coach_messages` in memory, with the table's unique constraints: one id, one reply a message, one pending reply. */
function table(rows: Row[] = []) {
  const state: { eatingConcernAt: string | null } = { eatingConcernAt: null };
  const onePending = (replyId: string) => !rows.some((r) => r.status === "pending" && r.id !== replyId);
  const messages: CoachMessages = {
    // Copies, as from a database: a later change to the row does not show in what was read.
    find: async (_, id) =>
      structuredClone({
        message: rows.find((r) => r.id === id && r.role === "user") ?? null,
        reply: rows.find((r) => r.reply_to === id) ?? null,
      }),
    answeringOther: async (_, id, since) => rows.some((r) => r.status === "pending" && r.reply_to !== id && r.updated_at > since),
    add: async (_, { id, text }, replyId, at) => {
      if (rows.some((r) => r.id === id) || !onePending(replyId)) return false;
      const base = { safety: null, created_at: at, updated_at: at };
      rows.push({ ...base, id, role: "user", content: text, status: "done", reply_to: null });
      rows.push({ ...base, id: replyId, role: "coach", content: "", status: "pending", reply_to: id });
      return true;
    },
    addReply: async (_, id, replyId, at) => {
      if (rows.some((r) => r.reply_to === id) || !onePending(replyId)) return false;
      rows.push({ id: replyId, role: "coach", content: "", status: "pending", reply_to: id, safety: null, created_at: at, updated_at: at });
      return true;
    },
    failLost: async (_, id, cutoff, at) => {
      for (const row of rows) {
        if (row.status === "pending" && row.reply_to !== id && row.updated_at <= cutoff) Object.assign(row, { status: "failed", updated_at: at });
      }
    },
    claim: async (_, seen, at) => {
      if (!onePending(seen.id)) return false;
      const row = rows.find((r) => r.id === seen.id && r.status === seen.status && r.updated_at === seen.updated_at);
      if (row) Object.assign(row, { status: "pending", content: "", safety: null, updated_at: at });
      return row !== undefined;
    },
    finish: async (_, { replyId, startedAt }, outcome, at) => {
      const row = rows.find((r) => r.id === replyId && r.status === "pending" && r.updated_at === startedAt);
      if (row) Object.assign(row, { ...outcome, updated_at: at });
      return row !== undefined;
    },
    setSafety: async (_, id, safety) => {
      for (const row of rows) if (row.id === id) row.safety = safety;
    },
    before: async (_, at, limit) =>
      rows
        .filter((r) => r.status === "done" && r.created_at < at)
        .slice(-limit)
        .map(({ role, content }) => ({ role, content })),
    noteEatingConcern: async (_, at) => void (state.eatingConcernAt = at),
    eatingConcernSince: async (_, since) => state.eatingConcernAt !== null && state.eatingConcernAt >= since,
  };
  const replyTo = (id: string) => rows.find((r) => r.reply_to === id);
  return { rows, state, messages, replyTo };
}

let clock = START;
const pass = (ms: number) => {
  clock += ms;
};

function setup(overrides: Partial<CoachDeps> = {}, rows: Row[] = []) {
  const db = table(rows);
  const work: (() => Promise<void>)[] = [];
  const deps = {
    authenticate: vi.fn().mockResolvedValue(user),
    recordUsage: vi.fn().mockResolvedValue(undefined),
    hasConsent: vi.fn().mockResolvedValue(true),
    messages: db.messages,
    loadFacts: vi.fn().mockResolvedValue(facts),
    tools: vi.fn().mockReturnValue(tools),
    answer: vi.fn<CoachDeps["answer"]>().mockResolvedValue(answer()),
    after: (run: () => Promise<void>) => void work.push(run),
    now: () => new Date(clock),
    ...overrides,
  };
  const send = (id = A, text = "How am I doing?") => handleCoach(post({ id, text, time_zone: "America/New_York" }), deps);
  const finish = async () => {
    for (const run of work.splice(0)) await run();
  };
  return { ...db, deps, work, send, finish };
}

function post(value: unknown): Request {
  return new Request("http://localhost/api/coach", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof value === "string" ? value : JSON.stringify(value),
  });
}

const saved = (id: string, minutesAgo: number, reply: Partial<Row> = {}): Row[] => {
  const at = new Date(START - minutesAgo * 60_000).toISOString();
  const base = { safety: null, created_at: at, updated_at: at };
  return [
    { ...base, id, role: "user", content: `Question ${id[0]}`, status: "done", reply_to: null },
    { ...base, id: `reply-${id[0]}`, role: "coach", content: "Answer", status: "done", reply_to: id, ...reply },
  ];
};

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  clock = START;
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("handleCoach, before anything is saved", () => {
  it("returns 401 when the caller is not signed in", async () => {
    const t = setup({ authenticate: vi.fn().mockResolvedValue(null) });
    expect((await t.send()).status).toBe(401);
    expect(t.rows).toEqual([]);
  });

  it("returns 400 for a body that is not JSON, is empty, or names no real time zone", async () => {
    const t = setup();
    for (const body of ["not json", { id: A, text: " ", time_zone: "UTC" }, { id: A, text: "Hi", time_zone: "Mars/Base" }]) {
      expect((await handleCoach(post(body), t.deps)).status).toBe(400);
    }
    expect(t.deps.hasConsent).not.toHaveBeenCalled();
    expect(t.rows).toEqual([]);
  });

  it("returns 403 until AI features are allowed", async () => {
    const t = setup({ hasConsent: vi.fn().mockResolvedValue(false) });
    const response = await t.send();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "consent_required" });
    expect(t.rows).toEqual([]);
  });

  it("returns 502 when the database is down, without logging the message", async () => {
    const t = setup({ hasConsent: vi.fn().mockRejectedValue(new Error("near 'my secret'")) });
    const response = await t.send(A, "my secret");
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "save_failed" });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("secret");
  });
});

describe("handleCoach, a new message", () => {
  it("has saved the message and a pending reply when it answers 202, and asks the coach only after", async () => {
    const t = setup();
    const response = await t.send();
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ id: A });
    expect(t.rows).toMatchObject([
      { id: A, role: "user", content: "How am I doing?", status: "done" },
      { role: "coach", status: "pending", reply_to: A, content: "" },
    ]);
    expect(t.deps.answer).not.toHaveBeenCalled();
    expect(t.work).toHaveLength(1);
  });

  it("fills in the reply and records both model calls, with no cost for a local model", async () => {
    const t = setup();
    await t.send();
    pass(9000);
    await t.finish();
    expect(t.replyTo(A)).toMatchObject({ status: "done", content: "You have 1,110 kcal left.", safety: null, updated_at: new Date(START + 9000).toISOString() });
    expect(t.deps.loadFacts).toHaveBeenCalledWith(user, "America/New_York", expect.any(Date));
    expect(t.deps.tools).toHaveBeenCalledWith(user, "America/New_York", facts);
    expect(t.deps.answer).toHaveBeenCalledWith({ turns: [{ role: "user", content: "How am I doing?" }], facts, tools, quiet: false }, expect.any(AbortSignal));
    expect(vi.mocked(t.deps.recordUsage).mock.calls.map(([, row]) => row)).toEqual([
      { route: "coach_safety", model: "gemma4:12b-mlx", input_tokens: 200, output_tokens: 5, cache_read_tokens: 0, cost_usd: null },
      { route: "coach", model: "gemma4:12b-mlx", input_tokens: 1500, output_tokens: 60, cache_read_tokens: 0, cost_usd: null },
    ]);
  });

  it("gives the coach the last 12 finished messages, oldest first, ending with the new one", async () => {
    const ids = ["3", "4", "5", "6", "7", "8", "9"].map((n) => n.repeat(8) + A.slice(8));
    const t = setup({}, [...ids.flatMap((id, i) => saved(id, 60 - i)), ...saved(B, 5, { status: "failed", content: "" })]);
    await t.send();
    await t.finish();
    const { turns } = vi.mocked(t.deps.answer).mock.calls[0]![0];
    expect(turns).toHaveLength(COACH_LIMITS.history);
    expect(turns.at(-1)).toEqual({ role: "user", content: "How am I doing?" });
    expect(turns.at(-2)).toEqual({ role: "user", content: "Question 2" });
    expect(turns.at(-3)).toEqual({ role: "coach", content: "Answer" });
  });

  it("cuts a reply to what the table holds, without splitting a character", async () => {
    const t = setup({ answer: vi.fn().mockResolvedValue(answer({ text: "🥦".repeat(4001) })) });
    await t.send();
    await t.finish();
    expect(t.replyTo(A)!.content).toBe("🥦".repeat(4000));
  });
});

describe("handleCoach, safety", () => {
  it("stores the match on the message and on its reply", async () => {
    const t = setup({ answer: vi.fn().mockResolvedValue(answer({ text: "Please talk to someone.", safety: "eating_concern", eatingConcern: true })) });
    await t.send();
    await t.finish();
    expect(t.rows.map((r) => r.safety)).toEqual(["eating_concern", "eating_concern"]);
  });

  it.each([
    [23, true],
    [25, false],
  ])("after an eating concern %i hours ago, quiet is %s and the facts are still passed", async (hours, quiet) => {
    const t = setup();
    t.state.eatingConcernAt = new Date(START - hours * 3_600_000).toISOString();
    await t.send();
    await t.finish();
    expect(t.deps.answer).toHaveBeenCalledWith(expect.objectContaining({ quiet, facts }), expect.any(AbortSignal));
  });

  const concern = (safety: CoachSafety) => vi.fn<CoachDeps["answer"]>().mockResolvedValueOnce(answer({ text: "You matter.", safety, eatingConcern: true })).mockResolvedValue(answer());

  it("is quiet after an eating concern hidden behind a graver match, and marks the message", async () => {
    const t = setup({ answer: concern("self_harm") });
    await t.send(A);
    await t.finish();
    expect(t.rows.map((r) => r.safety)).toEqual(["eating_concern", "self_harm"]);
    pass(60_000);
    await t.send(B);
    await t.finish();
    expect(vi.mocked(t.deps.answer).mock.calls[1]![0].quiet).toBe(true);
  });

  it("stays quiet when the chat is cleared", async () => {
    const t = setup({ answer: concern("eating_concern") });
    await t.send(A);
    await t.finish();
    t.rows.length = 0;
    pass(60_000);
    await t.send(B);
    await t.finish();
    expect(vi.mocked(t.deps.answer).mock.calls[1]![0].quiet).toBe(true);
  });

  it("does not give the reply when the quiet hours cannot be saved, so Try again starts them", async () => {
    const t = setup({ answer: concern("eating_concern") });
    t.messages.noteEatingConcern = vi.fn().mockRejectedValue(new Error("db down"));
    await t.send();
    await t.finish();
    expect(t.replyTo(A)!.status).toBe("failed");
  });

  it("is not quiet after another kind of match", async () => {
    const t = setup({}, saved(B, 60, { safety: "pain" }));
    await t.send();
    await t.finish();
    expect(t.deps.answer).toHaveBeenCalledWith(expect.objectContaining({ quiet: false }), expect.any(AbortSignal));
  });
});

describe("handleCoach, the same message again", () => {
  it.each([
    ["answered", { status: "done" as const }, 10],
    ["still being answered", { status: "pending" as const, content: "" }, 1],
  ])("does nothing when it is %s", async (_, reply, minutesAgo) => {
    const t = setup({}, saved(A, minutesAgo, reply));
    const before = structuredClone(t.rows);
    expect((await t.send()).status).toBe(202);
    expect(t.work).toHaveLength(0);
    expect(t.rows).toEqual(before);
  });

  it.each([
    ["failed", { status: "failed" as const, content: "" }, 1],
    ["was lost over 3 minutes ago", { status: "pending" as const, content: "" }, 4],
  ])("asks again when its reply %s, with the saved text and no second message", async (_, reply, minutesAgo) => {
    const t = setup({}, saved(A, minutesAgo, reply));
    expect((await t.send(A, "Different words")).status).toBe(202);
    expect(t.replyTo(A)).toMatchObject({ status: "pending", updated_at: new Date(START).toISOString() });
    await t.finish();
    expect(t.rows).toHaveLength(2);
    expect(t.replyTo(A)).toMatchObject({ status: "done", content: "You have 1,110 kcal left." });
    expect(vi.mocked(t.deps.answer).mock.calls[0]![0].turns).toEqual([{ role: "user", content: "Question 1" }]);
  });

  it("writes one reply for a message with none", async () => {
    const t = setup({}, saved(A, 5).slice(0, 1));
    expect((await t.send()).status).toBe(202);
    await t.finish();
    expect(t.rows).toHaveLength(2);
    expect(t.replyTo(A)!.status).toBe("done");
  });

  it("answers two sends at once with one message and one reply", async () => {
    const t = setup();
    const responses = await Promise.all([t.send(), t.send()]);
    expect(responses.map((r) => r.status)).toEqual([202, 202]);
    expect(t.rows).toHaveLength(2);
    expect(t.work).toHaveLength(1);
  });

  it("runs once when Try again is tapped twice at once", async () => {
    const t = setup({}, saved(A, 1, { status: "failed", content: "" }));
    const responses = await Promise.all([t.send(), t.send()]);
    expect(responses.map((r) => r.status)).toEqual([202, 202]);
    expect(t.work).toHaveLength(1);
  });
});

describe("handleCoach, another message while a reply is being written", () => {
  it("returns 409 and saves nothing, also when the message is one to ask again", async () => {
    const t = setup({}, [...saved(A, 5, { status: "failed", content: "" }), ...saved(B, 1, { status: "pending", content: "" })]);
    const before = structuredClone(t.rows);
    for (const id of [A, A.replace(/1/g, "3")]) {
      const response = await t.send(id);
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: "busy_replying" });
    }
    expect(t.rows).toEqual(before);
  });

  it("takes the message when the other reply has been lost", async () => {
    const t = setup({}, saved(B, 3, { status: "pending", content: "" }));
    expect((await t.send()).status).toBe(202);
    expect(t.replyTo(B)!.status).toBe("failed");
    expect(t.replyTo(A)!.status).toBe("pending");
  });

  it("asks again for a failed reply when another has been lost", async () => {
    const t = setup({}, [...saved(A, 9, { status: "failed", content: "" }), ...saved(B, 4, { status: "pending", content: "" })]);
    expect((await t.send()).status).toBe(202);
    expect([t.replyTo(A)!.status, t.replyTo(B)!.status]).toEqual(["pending", "failed"]);
  });

  it("takes one of two different messages sent at once, and answers the other 409", async () => {
    const t = setup();
    const responses = await Promise.all([t.send(A), t.send(B)]);
    expect(responses.map((r) => r.status).sort()).toEqual([202, 409]);
    expect(t.rows).toHaveLength(2);
    expect(t.work).toHaveLength(1);
  });

  it("asks again for one of two failed replies at once, and answers the other 409", async () => {
    const failed = { status: "failed" as const, content: "" };
    const t = setup({}, [...saved(A, 5, failed), ...saved(B, 4, failed)]);
    const responses = await Promise.all([t.send(A), t.send(B)]);
    expect(responses.map((r) => r.status).sort()).toEqual([202, 409]);
    expect(t.work).toHaveLength(1);
  });

  it("answers 409, not 502, when others keep getting in first", async () => {
    const t = setup();
    let tries = 0;
    t.messages.add = async () => {
      tries++;
      return false;
    };
    // Seen only once the tries have run out.
    t.messages.answeringOther = async () => tries >= 3;
    expect((await t.send()).status).toBe(409);
  });

  it("answers 502 when the message cannot be saved for another reason", async () => {
    const t = setup();
    t.messages.add = async () => false;
    expect((await t.send()).status).toBe(502);
  });
});

describe("handleCoach, when it goes wrong after the 202", () => {
  it.each([
    ["the model is not running", { answer: vi.fn().mockRejectedValue(new AiProviderError("unavailable")) }],
    ["the log cannot be read", { loadFacts: vi.fn().mockRejectedValue(new Error("db down")) }],
    ["the reply is empty", { answer: vi.fn().mockResolvedValue(answer({ text: "  " })) }],
  ])("ends as failed when %s", async (_, overrides) => {
    const t = setup(overrides);
    await t.send();
    pass(2000);
    await t.finish();
    expect(t.replyTo(A)).toMatchObject({ status: "failed", content: "", updated_at: new Date(START + 2000).toISOString() });
  });

  it("logs what kind of error it was, never its text", async () => {
    const t = setup({ answer: vi.fn().mockRejectedValue(new AiProviderError("unavailable", 404, { cause: "ate 900 kcal" })) });
    await t.send(A, "my secret");
    await t.finish();
    const lines = JSON.stringify(logged.mock.calls);
    expect(lines).toContain("unavailable");
    expect(lines).toContain("404");
    expect(lines).not.toMatch(/secret|900/);
  });

  it("records the usage even when the reply cannot be saved, and never throws", async () => {
    const t = setup();
    t.messages.finish = vi.fn().mockRejectedValue(new Error("db down"));
    await t.send();
    await expect(t.finish()).resolves.toBeUndefined();
    expect(t.deps.recordUsage).toHaveBeenCalledTimes(2);
    // Once as done, once as failed.
    expect(t.messages.finish).toHaveBeenCalledTimes(2);
  });

  it("still saves the reply when the usage cannot be recorded", async () => {
    const t = setup({ recordUsage: vi.fn().mockRejectedValue(new Error("db down")) });
    await t.send();
    await t.finish();
    expect(t.replyTo(A)!.status).toBe("done");
  });
});

describe("handleCoach, the deadline for a whole answer", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => void vi.useRealTimers());

  const never = () => new Promise<never>(() => {});

  it("stops the work and ends as failed before the app offers Try again", async () => {
    const work = vi.fn<CoachDeps["answer"]>().mockImplementation(never);
    const t = setup({ answer: work });
    await t.send();
    const finished = t.finish();
    await vi.advanceTimersByTimeAsync(169_000);
    const signal = work.mock.calls[0]![1];
    expect(signal.aborted).toBe(false);
    expect(t.replyTo(A)!.status).toBe("pending");
    await vi.advanceTimersByTimeAsync(1000);
    await finished;
    expect(signal.aborted).toBe(true);
    expect(t.replyTo(A)!.status).toBe("failed");
  });

  it("covers reading the log too", async () => {
    const t = setup({ loadFacts: vi.fn().mockImplementation(never) });
    await t.send();
    const finished = t.finish();
    await vi.advanceTimersByTimeAsync(170_000);
    await finished;
    expect(t.replyTo(A)!.status).toBe("failed");
  });

  it("leaves no timer behind after an answer", async () => {
    const t = setup();
    await t.send();
    await t.finish();
    expect(t.replyTo(A)!.status).toBe("done");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("handleCoach, a first attempt that comes back late", () => {
  const lateFirst = (first: () => Promise<CoachAnswer>) =>
    setup({ answer: vi.fn<CoachDeps["answer"]>().mockImplementationOnce(first).mockResolvedValue(answer({ text: "Second" })) });

  it.each([
    ["an answer", async () => answer({ text: "First", safety: "pain" as const })],
    ["an error", async () => Promise.reject(new Error("timed out"))],
  ])("leaves the retry alone when it ends with %s", async (_, first) => {
    const t = lateFirst(first);
    await t.send();
    pass(COACH_LIMITS.stuckMs + 1000);
    await t.send();
    const [late, retry] = t.work;
    await late!();
    expect(t.replyTo(A)).toMatchObject({ status: "pending", content: "" });
    expect(t.rows[0]!.safety).toBeNull();
    await retry!();
    expect(t.replyTo(A)).toMatchObject({ status: "done", content: "Second" });
  });

  it("does not overwrite the retry's answer", async () => {
    const t = lateFirst(async () => answer({ text: "Second" }));
    await t.send();
    pass(COACH_LIMITS.stuckMs + 1000);
    await t.send();
    const [late, retry] = t.work;
    await retry!();
    const answered = structuredClone(t.rows);
    await late!();
    expect(t.rows).toEqual(answered);
  });

  it("writes nothing to a chat cleared meanwhile", async () => {
    const t = setup();
    await t.send();
    t.rows.length = 0;
    await t.finish();
    expect(t.rows).toEqual([]);
    expect(logged).not.toHaveBeenCalled();
  });
});
