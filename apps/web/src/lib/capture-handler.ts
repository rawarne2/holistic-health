import { CaptureFailedError, type CaptureResult } from "@hh/ai";
import { CaptureRequestSchema, type CaptureDraft, type CaptureRequest, type MatchCandidate } from "@hh/shared";
import { handleAiRoute, type AiRouteDeps } from "@/lib/ai-handler";
import type { AuthedUser } from "@/lib/auth";

export type { UsageRow } from "@/lib/ai-handler";

/** A `captures` row as `apps/web` writes it. */
export type CaptureRow = {
  input_text: string | null;
  had_image: boolean;
  model: string;
  draft: CaptureDraft;
  matches: MatchCandidate[][];
};

export type CaptureDeps = AiRouteDeps & {
  parse: (input: CaptureRequest) => Promise<CaptureResult>;
  /** Candidates per item for each item's search terms, as the signed-in user. */
  match: (user: AuthedUser, terms: string[][]) => Promise<MatchCandidate[][]>;
  /** Saves the capture as the signed-in user and returns its id. */
  storeCapture: (user: AuthedUser, row: CaptureRow) => Promise<string>;
};

export function handleCapture(request: Request, deps: CaptureDeps): Promise<Response> {
  return handleAiRoute(request, deps, {
    route: "capture",
    schema: CaptureRequestSchema,
    run: deps.parse,
    describeFailure: (error) =>
      error instanceof CaptureFailedError ? { error: "capture_failed", reason: error.reason } : null,
    // Matching and storing never take the draft away: a failure means estimates, or no capture id.
    extend: async (user, input, result) => {
      const items = result.draft.kind === "meal" ? (result.draft.meal?.items ?? []) : [];
      let matches: MatchCandidate[][] = items.map(() => []);
      if (items.length > 0) {
        try {
          matches = await deps.match(user, items.map((item) => item.search_terms));
        } catch (error) {
          console.error("Could not match capture items", error);
        }
      }
      let capture_id: string | null = null;
      try {
        capture_id = await deps.storeCapture(user, {
          input_text: input.text ?? null,
          had_image: input.image !== undefined,
          model: result.model,
          draft: result.draft,
          matches,
        });
      } catch (error) {
        console.error("Could not store capture", error);
      }
      return { matches, capture_id };
    },
  });
}
