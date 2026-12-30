import type { TokenUsage } from "./pricing";

/** What one AI call used. */
export type Spent = { model: string; usage: TokenUsage };

/** The model answered, but not with anything we can use. The call was still made, and `spent` says what it used. */
export class UnusableAnswerError extends Error {
  spent?: Spent;
}

/** Runs `read` on a model's answer. When the answer is unusable, the error leaves with what the call used. */
export function readAnswer<T>(model: string, usage: TokenUsage | undefined, read: () => T): T {
  try {
    return read();
  } catch (error) {
    // The provider does not always report tokens for an answer it refused to give; the call still counts.
    if (error instanceof UnusableAnswerError) error.spent = { model, usage: usage ?? { input_tokens: 0, output_tokens: 0 } };
    throw error;
  }
}
