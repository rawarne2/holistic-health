import { AiProviderError } from "@hh/ai";

/** A failed Supabase request. The code tells failures apart; the message can quote what the user wrote. */
export class DbError extends Error {
  readonly code: string;

  constructor({ message, code }: { message: string; code?: string }) {
    super(message);
    this.name = "DbError";
    this.code = code ?? "";
  }
}

/** What kind of error it was, for the server's log: never its message, which can quote health data. */
export function errorKind(error: unknown): string {
  if (error instanceof AiProviderError) return `${error.name} ${error.kind} ${error.status ?? ""}`.trim();
  if (error instanceof DbError) return `${error.name} ${error.code}`.trim();
  return error instanceof Error ? error.name : typeof error;
}
