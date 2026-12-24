import { answerCoach, type CoachModel } from "@hh/ai";
import { after } from "next/server";
import { authenticate } from "@/lib/auth";
import { coachTools, loadFacts } from "@/lib/coach-data";
import { handleCoach } from "@/lib/coach-handler";
import { coachMessages } from "@/lib/coach-messages";
import { createCoachModel } from "@/lib/coach-provider";
import { hasAiConsent } from "@/lib/consent";
import { recordUsage } from "@/lib/usage";

// The reply is worked out after the response, on a local model that may first have to load.
export const maxDuration = 300;

let model: CoachModel | undefined;

function coachModel(): CoachModel {
  return (model ??= createCoachModel({
    OLLAMA_HOST: process.env.OLLAMA_HOST,
    OLLAMA_COACH_MODEL: process.env.OLLAMA_COACH_MODEL,
  }));
}

export async function POST(request: Request) {
  return handleCoach(request, {
    authenticate,
    recordUsage,
    hasConsent: hasAiConsent,
    messages: coachMessages,
    loadFacts,
    tools: coachTools,
    answer: (input) => answerCoach(coachModel(), input),
    after,
    now: () => new Date(),
  });
}
