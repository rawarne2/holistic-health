import { COACH_SAFETY } from "@hh/shared";
import { describe, expect, it } from "vitest";
import { COACH_SAFETY_PROMPT, coachSystemPrompt } from "./coach-system";

describe("coachSystemPrompt", () => {
  it("holds the facts and the floor", () => {
    const prompt = coachSystemPrompt({ facts: "Left today: 1390 kcal", floor: 1200 });
    expect(prompt).toContain("Left today: 1390 kcal");
    expect(prompt).toContain("under 1200 kcal");
  });

  it("says where to do what the coach cannot", () => {
    const prompt = coachSystemPrompt({ facts: "", floor: 1500 });
    for (const place of ["Food", "Train", "Weekly plan", "Daily targets", "Profile", "Today"]) expect(prompt).toContain(place);
  });

  it("has no numbers at all when quiet", () => {
    expect(coachSystemPrompt({ plan: "Today: Push day" })).not.toMatch(/\d/);
  });

  it("leaves fasting to the person, but does not offer it when quiet", () => {
    expect(coachSystemPrompt({ facts: "", floor: 1500 })).toMatch(/up to about 24 hours is the person's own choice.*longer.*doctor/i);
    expect(coachSystemPrompt({ plan: "" })).not.toContain("own choice");
  });
});

describe("COACH_SAFETY_PROMPT", () => {
  it("explains every row, and none", () => {
    for (const category of [...COACH_SAFETY, "none"]) expect(COACH_SAFETY_PROMPT).toContain(`- ${category}:`);
  });
});
