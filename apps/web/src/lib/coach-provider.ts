import { ollamaCoach, type CoachModel } from "@hh/ai";
import { Ollama } from "ollama";

const DEFAULT_HOST = "http://localhost:11434";
// One call to the model. When Ollama hangs, the safety check and the reply both run out inside the 3 minutes
// after which the app offers Try again.
const CALL_TIMEOUT_MS = 85_000;

export type CoachEnv = { OLLAMA_HOST?: string; OLLAMA_COACH_MODEL?: string };

const fetchWithTimeout: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) });

/** The coach's model, on Ollama. OLLAMA_COACH_MODEL overrides the default model. */
export function createCoachModel(env: CoachEnv): CoachModel {
  const client = new Ollama({ host: env.OLLAMA_HOST || DEFAULT_HOST, fetch: fetchWithTimeout });
  return ollamaCoach(client, env.OLLAMA_COACH_MODEL || undefined);
}
