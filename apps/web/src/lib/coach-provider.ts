import { ollamaCoach, type CoachModel } from "@hh/ai";
import { Ollama } from "ollama";

const DEFAULT_HOST = "http://localhost:11434";
// One call to the model, so a hung safety check still leaves time for the reply within the answer's deadline.
const CALL_TIMEOUT_MS = 85_000;

export type CoachEnv = { OLLAMA_HOST?: string; OLLAMA_COACH_MODEL?: string };

/**
 * The coach's model for one answer, on Ollama: `deadline` stops every call the answer makes. The client holds no
 * connection, so making one each time costs nothing. OLLAMA_COACH_MODEL overrides the default model.
 */
export function createCoachModel(env: CoachEnv, deadline: AbortSignal, callTimeoutMs = CALL_TIMEOUT_MS): CoachModel {
  const client = new Ollama({
    host: env.OLLAMA_HOST || DEFAULT_HOST,
    fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.any([deadline, AbortSignal.timeout(callTimeoutMs)]) }),
  });
  return ollamaCoach(client, env.OLLAMA_COACH_MODEL || undefined);
}
