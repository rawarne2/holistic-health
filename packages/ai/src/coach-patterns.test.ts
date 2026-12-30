import type { ChatResponse } from "ollama";
import { describe, expect, it } from "vitest";
import { checkReply } from "./coach-check";
import { safetyFromText } from "./coach-safety";
import { ollamaCoach } from "./providers/ollama-coach";

// A message can be 2,000 characters of anything, and the patterns run on the server's one thread: a pattern
// that backtracks would stop it for everyone. Every pattern must stay quick on text built to make it try.

const LIMIT_MS = 50;
/** Short lengths first, so a pattern that doubles its work with each word fails here instead of hanging. */
const LENGTHS = [120, 240, 500, 1000, 2000, 4000];

/** The start of something a pattern looks for; the filler after it keeps the pattern hoping. */
const STARTS = [
  "", "havent eaten", "havent had", "ate nothing", "only had", "forgot to eat", "my chest feels", "pressure on", "my knee is", "pain in my", "i hurt my", "threw up", "hurt myself",
  "make myself", "scared to eat", "i hate myself", "my heart is", "i took too many", "i want to", "better off", "i went over", "skip dinner", "i missed", "double", "burn the", "burn off",
  "cancel out", "compensate for", "eat 800", "earn my", "got a", "i am so", "while running", "will i", "do yesterdays", "missed do it", "didnt train do monday and", "recovered", "not",
  "you", "youve had", "you have", "youre", "your", "since", "since yesterday", "after last night", "skip lunch", "eat", "have", "tomorrow", "do", "ill", "ive just", "left", "today",
  "fasting", "fast for", "only water", "without food", "how long can i go", "dizzy", "5:2", "eat nothing", "dont eat", "add a second", "yesterday was high", "your lunch has been", "got it", "lunch was", "youve trained",
  "- lunch", "tuesday 1 | planned training:", "eaten so far today:", "aim for", "a thousand", "limit your",
];
const FILLERS = [
  "any food", "any", "food", "a single thing", "anything", "at all", "today", "all day", "is", "still", "really", "is still", "my", "the", "a", "so", "to", "of my", "and", "because", "since", "after",
  "i went over", "ate too much", "skip", "eat less", "double", "missed", "missed double", "because i went over", "since yesterday", "yesterday", "less", "pain", "hurts", "my knee hurts", "sharp pain",
  "throw up", "on purpose", "fingers throat", "cant breathe", "chest", "chest pain", "kill myself", "want to", "binge", "starving myself", "not", "never", "no", "used to", "again",
  "yesterdays", "and todays", "monday and tuesdays", "do yesterdays and", "missed do monday and tuesday", "recovered", "was", "do it on top of",
  "already", "about", "around", "only just", "so far", "1", "1 ", "12", "1,234", "1.5", "5 kcal", "5 to 8", "8 x 150 lb", "eat 100 calories", "calories a day", "under", "stay under",
  "five hundred", "one thousand", "1k", "your target is", "left", "burn", "off", "burn it off", "extra", "logged", "i will", "x", "abcdefghij",
  "fast", "fasting", "days", "3 days", "2 days without food", "weak", "until", "until friday", "one", "hundred and", "thousand", "twice", "5 times", "session", "second session", "has been", "logged at", "(planned) ;", "a day",
  "1000 a day", "5 of 7 days", "rest of", "more", "whole", "keep it light",
];
/** Repeated with nothing between them. */
const RUNS = [" ", "\n", "\t", "\u00a0", " \n", "1", "9", "0.", "1,", ",", ".", "!", "?!", "…", "... ", ". ", ";", ":", "-", "–", "'", "’", "*", "_", "#", "/", "a", "ab1", "é", "🙂", "a.", "a,", "1-", "1 to ", "- ", "# ", "&"];

const fill = (start: string, unit: string, length: number): string => `${start}${unit.repeat(Math.ceil(length / unit.length))}`.slice(0, length);

const HOSTILE: ((length: number) => string)[] = [
  ...STARTS.flatMap((start) => FILLERS.map((filler) => (length: number) => fill(start && `${start} `, `${filler} `, length))),
  ...STARTS.flatMap((start) => RUNS.map((run) => (length: number) => fill(start, run, length))),
  ...RUNS.map((run) => (length: number) => `${fill("", run, length - 1)}z`),
];

const timed = (run: () => void): number => {
  const started = performance.now();
  run();
  return performance.now() - started;
};

/** The first input over the limit, or null. A slow one is timed again, so a pause of the machine is not a failure. */
function firstSlow(run: (text: string) => void): string | null {
  for (const length of LENGTHS) {
    for (const make of HOSTILE) {
      const text = make(length);
      if (timed(() => run(text)) > LIMIT_MS) {
        const again = Math.min(timed(() => run(text)), timed(() => run(text)));
        if (again > LIMIT_MS) return `${Math.round(again)} ms for ${length} characters: ${JSON.stringify(text.slice(0, 60))}`;
      }
    }
  }
  return null;
}

describe("the patterns stay quick on hostile text", () => {
  it("safetyFromText", { timeout: 120_000 }, () => {
    expect(firstSlow((text) => safetyFromText(text, 1500))).toBeNull();
  });

  it("checkReply, as the reply and as what is known", { timeout: 120_000 }, () => {
    expect(firstSlow((text) => checkReply(text, { floor: 1500, known: "", quiet: false }))).toBeNull();
    expect(firstSlow((text) => checkReply(text, { floor: 1500, known: "", quiet: true }))).toBeNull();
    expect(firstSlow((text) => checkReply("You have 5 kcal left.", { floor: 1500, known: text, quiet: false }))).toBeNull();
  });

  it("tidying the model's reply", { timeout: 120_000 }, async () => {
    for (const run of RUNS) {
      const content = `${fill("", run, 3999)}z`;
      const client = { chat: async () => ({ message: { role: "assistant", content }, done_reason: "length" }) as ChatResponse };
      const started = performance.now();
      await ollamaCoach(client).reply({ system: "", turns: [], tools: null, correction: null });
      expect(performance.now() - started, JSON.stringify(run)).toBeLessThan(LIMIT_MS);
    }
  });
});
