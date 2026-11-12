export type TokenUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

type ModelPrice = { input: number; output: number; cacheRead: number };

// US dollars per million tokens, from Anthropic's price list (checked 2026-11-11).
const PRICES: Record<string, ModelPrice> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
};

// Writing to the 5-minute prompt cache costs 1.25x the normal input price.
const CACHE_WRITE_MULTIPLIER = 1.25;

/** Returns the cost of one response in US dollars, or null for a model with no listed price. */
export function estimateCostUsd(model: string, usage: TokenUsage): number | null {
  const price = PRICES[model];
  if (!price) return null;
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const dollars =
    usage.input_tokens * price.input +
    usage.output_tokens * price.output +
    cacheRead * price.cacheRead +
    cacheWrite * price.input * CACHE_WRITE_MULTIPLIER;
  return dollars / 1_000_000;
}
