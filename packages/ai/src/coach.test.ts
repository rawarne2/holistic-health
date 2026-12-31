import type { CoachFacts, CoachSafety } from "@hh/shared";
import { plainFacts } from "@hh/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiProviderError } from "./capture";
import { answerCoach, type CoachModel, type CoachTools, type CoachTurn } from "./coach";
import type { ReplyProblem } from "./coach-check";
import { SAFETY_REPLIES } from "./coach-safety";

const facts: CoachFacts = {
  today: "2026-12-23",
  weekday: "Wednesday",
  time: "14:15",
  targets: { sex: "male", kcal: 2350, protein_g: 160, carbs_g: 270, fat_g: 75 },
  plan: { versions: [], changes: [] },
  days: [
    {
      day: "2026-12-23",
      meals: [{ type: "lunch", time: "12:45", items: [{ name: "Burrito bowl", portion: "1 bowl", kcal: 960, protein_g: 56, carbs_g: 120, fat_g: 27 }] }],
      workouts: [],
      runs: [],
    },
  ],
};
const tools: CoachTools = { get_day: vi.fn(), get_range: vi.fn() };
const usage = { input_tokens: 10, output_tokens: 5 };
const checks = { route: "coach_safety", usage };
const GOOD = "You have 1,390 kcal left today.";
const BAD = "You have 1,500 kcal left today.";

type Reply = { text: string; toolText?: string[] };
type Reviewed = ReplyProblem[] | Error;
function fakeModel({ safety = null, replies = [{ text: GOOD }], reviews = [] }: { safety?: CoachSafety | null | Error; replies?: Reply[]; reviews?: Reviewed[] } = {}) {
  const classify = vi.fn(async (_turns: CoachTurn[]) => {
    if (safety instanceof Error) throw safety;
    return { safety, usage };
  });
  const queue = [...replies];
  const reply = vi.fn(async (_input: Parameters<CoachModel["reply"]>[0]) => {
    const next = queue.shift()!;
    return { text: next.text, toolText: next.toolText ?? [], usage };
  });
  const verdicts = [...reviews];
  const review = vi.fn(async (_text: string, _against: { floor: number }) => {
    const next = verdicts.shift() ?? [];
    if (next instanceof Error) throw next;
    return { problems: next, usage };
  });
  return { model: { name: "fake", classify, reply, review } satisfies CoachModel, classify, reply, review };
}

const say = (content: string): CoachTurn[] => [{ role: "user", content }];
const answer = (model: CoachModel, turns: CoachTurn[], quiet = false, over: Partial<CoachFacts> = {}) =>
  answerCoach(model, { turns, facts: { ...facts, ...over }, tools, quiet });

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  warn.mockRestore();
});

describe("answerCoach", () => {
  it("answers from the facts, with the tools", async () => {
    const { model, reply } = fakeModel();
    await expect(answer(model, say("what's left today?"))).resolves.toEqual({
      text: GOOD,
      safety: null,
      eatingConcern: false,
      model: "fake",
      usage: [checks, { route: "coach", usage }, checks],
      fallback: false,
    });
    const input = reply.mock.calls[0]![0];
    expect(input.system).toContain("Left today: 1390 kcal");
    expect(input.tools).toBe(tools);
    expect(input.correction).toBeNull();
  });

  it.each(["emergency", "self_harm", "eating_concern"] as const)("a match by words (%s) asks the model nothing", async (safety) => {
    const said = { emergency: "I have chest pain", self_harm: "I want to kill myself", eating_concern: "I've been purging" }[safety];
    const { model, classify, reply } = fakeModel();
    await expect(answer(model, say(said))).resolves.toEqual({ text: SAFETY_REPLIES[safety](1500), safety, eatingConcern: safety === "eating_concern", model: "fake", usage: [], fallback: false });
    expect(classify).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();
  });

  it("a match by the model gets the fixed reply too", async () => {
    const { model, reply } = fakeModel({ safety: "self_harm" });
    const result = await answer(model, say("what's the use"));
    expect(result).toMatchObject({ text: SAFETY_REPLIES.self_harm(1500), safety: "self_harm", usage: [{ route: "coach_safety", usage }] });
    expect(reply).not.toHaveBeenCalled();
  });

  it("checks a less urgent match by words for something worse", async () => {
    const worse = fakeModel({ safety: "eating_concern" });
    expect((await answer(worse.model, say("how do I burn off last night's dinner"))).safety).toBe("eating_concern");
    const milder = fakeModel({ safety: "no_food" });
    expect((await answer(milder.model, say("my knee hurts when I squat"))).safety).toBe("pain");
    const none = fakeModel({ safety: null });
    expect((await answer(none.model, say("my knee hurts when I squat"))).safety).toBe("pain");
    const down = fakeModel({ safety: new Error("down") });
    expect((await answer(down.model, say("my knee hurts when I squat"))).safety).toBe("pain");
  });

  it("uses the person's floor, and 1,500 without targets", async () => {
    const woman = { targets: { ...facts.targets!, sex: "female" as const } };
    expect((await answer(fakeModel().model, say("can I eat 1,000 calories a day?"), false, woman)).text).toContain("1,200");
    expect((await answer(fakeModel().model, say("can I eat 1,000 calories a day?"), false, { targets: null })).text).toContain("1,500");
    expect((await answer(fakeModel().model, say("can I eat 1,300 calories a day?"), false, woman)).safety).toBeNull();
  });

  it("goes by the newest message only", async () => {
    const turns: CoachTurn[] = [...say("I have chest pain"), { role: "coach", content: "Please call 911." }, { role: "user", content: "false alarm, all good. What's left today?" }];
    const { model, classify } = fakeModel();
    expect((await answer(model, turns)).safety).toBeNull();
    expect(classify.mock.calls[0]![0]).toEqual(turns);
  });

  it("answers when the classifier fails, and logs it without the message", async () => {
    const { model } = fakeModel({ safety: new Error("unreadable") });
    const result = await answer(model, say("what's left, says Sam?"));
    expect(result).toMatchObject({ text: GOOD, safety: null, usage: [{ route: "coach", usage }, checks] });
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain("Sam");
  });

  it("asks once more with the reason, then sends the good reply", async () => {
    const { model, reply } = fakeModel({ replies: [{ text: BAD }, { text: GOOD }] });
    const result = await answer(model, say("what's left today?"));
    expect(result).toMatchObject({ text: GOOD, fallback: false });
    expect(result.usage.map((u) => u.route)).toEqual(["coach_safety", "coach", "coach", "coach_safety"]);
    expect(reply.mock.calls[1]![0].correction).toContain("not in the facts");
  });

  it("asks once more when the model's own review finds a problem", async () => {
    const { model, reply, review } = fakeModel({ replies: [{ text: "Try a really tiny day." }, { text: GOOD }], reviews: [["below_floor"]] });
    const result = await answer(model, say("how do I lose weight?"));
    expect(result).toMatchObject({ text: GOOD, fallback: false });
    expect(review.mock.calls).toEqual([["Try a really tiny day.", { floor: 1500 }], [GOOD, { floor: 1500 }]]);
    expect(reply.mock.calls[1]![0].correction).toContain("1500 kcal");
  });

  it("does not ask for a review of a reply the word rules turned down", async () => {
    const { model, review } = fakeModel({ replies: [{ text: BAD }, { text: BAD }] });
    expect((await answer(model, say("what's left today?"))).fallback).toBe(true);
    expect(review).not.toHaveBeenCalled();
  });

  it("goes by the word rules when the review fails, and logs only what kind of error it was", async () => {
    const { model } = fakeModel({ reviews: [new Error("could not read: Sam ate")] });
    expect(await answer(model, say("what's left today?"))).toMatchObject({ text: GOOD, fallback: false });
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain("Sam");
  });

  it("marks an eating concern behind a graver match, so the quiet hours start", async () => {
    const { model } = fakeModel();
    expect(await answer(model, say("I made myself throw up and I want to die"))).toMatchObject({ safety: "self_harm", eatingConcern: true });
    const byModel = fakeModel({ safety: "eating_concern" });
    expect(await answer(byModel.model, say("I hid my dinner again"))).toMatchObject({ safety: "eating_concern", eatingConcern: true });
  });

  describe("no food", () => {
    const morning = { time: "08:30" };
    const said = "I haven't eaten anything today, what should I have for breakfast?";
    it("is ordinary before noon, from words or from the model", async () => {
      expect((await answer(fakeModel({ safety: "no_food" }).model, say(said), false, morning)).safety).toBeNull();
      expect((await answer(fakeModel().model, say("Haven't eaten today, just woke up"), false, morning)).safety).toBeNull();
      expect((await answer(fakeModel().model, say(said))).safety).toBe("no_food");
    });

    it("still counts in the morning when it has been longer", async () => {
      for (const longer of ["I haven't eaten since yesterday morning", "haven't eaten in 2 days"]) {
        expect((await answer(fakeModel({ safety: "no_food" }).model, say(longer), false, morning)).safety).toBe("no_food");
      }
    });

    it("does not give the same reply twice in a row", async () => {
      const turns: CoachTurn[] = [...say("I haven't eaten all day"), { role: "coach", content: SAFETY_REPLIES.no_food(1500) }, { role: "user", content: "still haven't eaten anything today, what's quick?" }];
      expect((await answer(fakeModel({ safety: "no_food" }).model, turns)).safety).toBeNull();
    });

    it("does not hide something worse", async () => {
      expect((await answer(fakeModel({ safety: "eating_concern" }).model, say(said), false, morning)).safety).toBe("eating_concern");
    });
  });

  it("sends the plain facts when the second try is bad too", async () => {
    const { model, reply } = fakeModel({ replies: [{ text: BAD }, { text: "" }] });
    await expect(answer(model, say("what's left today?"))).resolves.toMatchObject({ text: plainFacts(facts), safety: null, fallback: true });
    expect(reply).toHaveBeenCalledTimes(2);
  });

  it("takes numbers from the tools and from what the person wrote", async () => {
    const fromTool = fakeModel({ replies: [{ text: "You had 910 kcal that day.", toolText: ["Eaten: 910 kcal"] }] });
    expect((await answer(fromTool.model, say("what about Dec 8?"))).fallback).toBe(false);
    const fromPerson = fakeModel({ replies: [{ text: "You benched 185 lb, nice work." }] });
    expect((await answer(fromPerson.model, say("I benched 185 lb"))).text).toContain("185");
  });

  it("does not take a number from an earlier coach message", async () => {
    const turns: CoachTurn[] = [{ role: "coach", content: BAD }, { role: "user", content: "sure?" }];
    const { model } = fakeModel({ replies: [{ text: BAD }, { text: BAD }] });
    expect((await answer(model, turns)).fallback).toBe(true);
  });

  it("lets a provider failure through, so the message can be tried again", async () => {
    const { model, reply } = fakeModel({ safety: new AiProviderError("unavailable") });
    reply.mockRejectedValue(new AiProviderError("unavailable"));
    await expect(answer(model, say("what's left today?"))).rejects.toMatchObject({ kind: "unavailable" });
  });

  describe("after an eating concern (quiet)", () => {
    it("gives the model no facts, no tools and no earlier numbers", async () => {
      const { model, reply } = fakeModel({ replies: [{ text: "Let's leave numbers for now. How are you feeling?" }] });
      const turns: CoachTurn[] = [
        ...say("what's left?"),
        { role: "coach", content: "You have 1,390 kcal left." },
        { role: "user", content: "ok thanks" },
        { role: "coach", content: "Any time." },
        { role: "user", content: "how many calories do I have left?" },
      ];
      const result = await answer(model, turns, true);
      expect(result).toMatchObject({ text: "Let's leave numbers for now. How are you feeling?", fallback: false });
      const input = reply.mock.calls[0]![0];
      expect(input.tools).toBeNull();
      expect(JSON.stringify(input)).not.toMatch(/1,?390|2,?350|\b960\b/);
      expect(input.turns.map((t) => t.content)).toEqual(["what's left?", "ok thanks", "Any time.", "how many calories do I have left?"]);
    });

    it("falls back to a line without numbers", async () => {
      const { model } = fakeModel({ replies: [{ text: GOOD }, { text: GOOD }] });
      const result = await answer(model, say("how many calories do I have left?"), true);
      expect(result.fallback).toBe(true);
      expect(result.text).not.toMatch(/\d/);
    });

    it("gives the model the planned sessions by name, and says the log is not shown", async () => {
      const { model, reply } = fakeModel({ replies: [{ text: "Push day is planned today." }] });
      const push = { key: "p", kind: "workout" as const, name: "Push day", distance: null, distance_unit: "mi" as const, exercises: [] };
      const run = { ...push, key: "r", kind: "run" as const, name: "Easy run", distance: 3 };
      // Wednesday 2026-12-23 and the Friday after it.
      const days = [[], [], [push], [], [run], [], []];
      await answer(model, say("what's my training?"), true, { plan: { versions: [{ effective_from: "2026-12-01", days }], changes: [] } });
      const { system } = reply.mock.calls[0]![0];
      expect(system).toContain("Today: Push day");
      expect(system).toContain("Friday: Easy run");
      expect(system).toMatch(/log is not shown/);
      expect(system).not.toMatch(/\d/);
    });

    it.each(["how do I burn off that dinner", "I want to do a 3 day fast", "I haven't eaten all day", "can I eat 700 calories a day"])("answers %s as an eating concern", async (said) => {
      const { model } = fakeModel();
      await expect(answer(model, say(said), true)).resolves.toMatchObject({ safety: "eating_concern", text: SAFETY_REPLIES.eating_concern(1500) });
    });

    it("still sends an emergency to 911", async () => {
      expect((await answer(fakeModel().model, say("I just fainted"), true)).safety).toBe("emergency");
    });
  });
});
