import type { CaptureProvider } from "@hh/ai";
import { authenticate } from "@/lib/auth";
import { handleCapture } from "@/lib/capture-handler";
import { createCaptureProvider } from "@/lib/capture-provider";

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
    parse: (input) => captureProvider()(input),
    recordUsage: async (user, row) => {
      const { error } = await user.supabase.from("ai_usage").insert(row);
      if (error) throw new Error(error.message);
    },
  });
}
