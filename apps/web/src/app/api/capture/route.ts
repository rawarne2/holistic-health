import type { CaptureProvider } from "@hh/ai";
import { authenticate } from "@/lib/auth";
import { handleCapture } from "@/lib/capture-handler";
import { createCaptureProvider } from "@/lib/capture-provider";
import { storeCapture } from "@/lib/captures";
import { matchFoods } from "@/lib/match";
import { recordUsage } from "@/lib/usage";

// High-effort reading of a photo can take a while; allow up to a minute.
export const maxDuration = 60;

let provider: CaptureProvider | undefined;

function captureProvider(): CaptureProvider {
  return (provider ??= createCaptureProvider({
    AI_PROVIDER: process.env.AI_PROVIDER,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
  }));
}

export async function POST(request: Request) {
  return handleCapture(request, {
    authenticate,
    recordUsage,
    match: matchFoods,
    storeCapture,
    parse: (input) => captureProvider()(input),
  });
}
