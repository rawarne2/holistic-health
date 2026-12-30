import { describe, expect, it } from "vitest";

import { COACH_LIMITS, CoachRequestSchema, isCoachRange } from "./coach";

const request = (over: object = {}) => ({
  id: "5f0c2b8e-5d3a-4f9e-9a57-0f6f4d1f2a10",
  text: "How am I doing?",
  time_zone: "America/New_York",
  ...over,
});

describe("isCoachRange", () => {
  it("takes 1 to 31 days, both ends counted, in order", () => {
    expect(isCoachRange("2026-12-01", "2026-12-01")).toBe(true);
    expect(isCoachRange("2026-12-01", "2026-12-31")).toBe(true);
    expect(isCoachRange("2026-11-30", "2026-12-31")).toBe(false);
    expect(isCoachRange("2026-12-02", "2026-12-01")).toBe(false);
  });
});

describe("CoachRequestSchema", () => {
  it("accepts a message with a time zone, trimmed", () => {
    expect(CoachRequestSchema.parse(request({ text: "  Hi  " })).text).toBe("Hi");
  });

  it("rejects a time zone it does not know", () => {
    expect(CoachRequestSchema.safeParse(request({ time_zone: "Mars/Olympus" })).success).toBe(false);
    expect(CoachRequestSchema.safeParse(request({ time_zone: "" })).success).toBe(false);
  });

  it("rejects an empty or too long message, and a bad id", () => {
    expect(CoachRequestSchema.safeParse(request({ text: "   " })).success).toBe(false);
    expect(CoachRequestSchema.safeParse(request({ text: "a".repeat(COACH_LIMITS.message + 1) })).success).toBe(false);
    expect(CoachRequestSchema.safeParse(request({ id: "1" })).success).toBe(false);
  });
});
