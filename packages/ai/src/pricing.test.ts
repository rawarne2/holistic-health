import { describe, expect, it } from "vitest";
import { estimateCostUsd } from "./pricing";

describe("estimateCostUsd", () => {
  it("prices input and output tokens for claude-opus-5-5", () => {
    expect(estimateCostUsd("claude-opus-5-5", { input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBeCloseTo(24, 6);
  });
  it("prices a typical photo capture", () => {
    expect(estimateCostUsd("claude-opus-5-5", { input_tokens: 3500, output_tokens: 700 })).toBeCloseTo(0.028, 6);
  });
  it("prices cache reads and cache writes", () => {
    expect(
      estimateCostUsd("claude-opus-5-5", { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 1_000_000 }),
    ).toBeCloseTo(5.2, 6);
  });
  it("prices gemini-3.8-flash, including cached input", () => {
    expect(
      estimateCostUsd("gemini-3.8-flash", { input_tokens: 1_000_000, output_tokens: 1_000_000, cache_read_input_tokens: 1_000_000 }),
    ).toBeCloseTo(4.575, 6);
  });
  it("prices gemini-3.6-flash the same as gemini-3.8-flash, and gemini-4-hydrogen higher", () => {
    const usage = { input_tokens: 1_000_000, output_tokens: 1_000_000 };
    expect(estimateCostUsd("gemini-3.6-flash", usage)).toBeCloseTo(4.5, 6);
    expect(estimateCostUsd("gemini-4-hydrogen", usage)).toBeCloseTo(9, 6);
  });
  it("prices gemini-3.5-flash-lite", () => {
    expect(
      estimateCostUsd("gemini-3.5-flash-lite", { input_tokens: 1_000_000, output_tokens: 1_000_000, cache_read_input_tokens: 1_000_000 }),
    ).toBeCloseTo(2.83, 6);
  });
  it("returns null for a model with no listed price", () => {
    expect(estimateCostUsd("some-other-model", { input_tokens: 10, output_tokens: 10 })).toBeNull();
  });
});
