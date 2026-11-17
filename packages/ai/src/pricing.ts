export type TokenUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

type ModelPrice = { input: number; output: number; cacheRead: number };

// List prices in US dollars per million tokens (checked 2026-11-16). Cost is recorded at
// list price even while a free tier or credits cover the bill, so the real cost per user is known.
const PRICES: Record<string, ModelPrice> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  // Google lists these as doubling on 2027-01-01 (to 1.5 / 7.5 / 0.15).
  "gemini-3.8-flash": { input: 0.75, output: 3.75, cacheRead: 0.075 },
  "gemini-3.6-flash": { input: 0.75, output: 3.75, cacheRead: 0.075 },
  "gemini-4-hydrogen": { input: 1.5, output: 7.5, cacheRead: 0.075 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5, cacheRead: 0.03 },
};

// Anthropic only: writing to the 5-minute prompt cache costs 1.25x the normal input price.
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
