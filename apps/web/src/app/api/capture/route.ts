import Anthropic from "@anthropic-ai/sdk";
import { parseCapture } from "@hh/ai";
import { authenticate } from "@/lib/auth";
import { handleCapture } from "@/lib/capture-handler";

// Reading a photo usually takes a few seconds; allow up to a minute.
export const maxDuration = 60;

let anthropic: Anthropic | undefined;

export async function POST(request: Request) {
  return handleCapture(request, {
    authenticate,
    parse: (input) => parseCapture((anthropic ??= new Anthropic()), input),
    recordUsage: async (user, row) => {
      const { error } = await user.supabase.from("ai_usage").insert(row);
      if (error) throw new Error(error.message);
    },
  });
}
