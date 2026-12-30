import type { LabelProvider } from "@hh/ai";
import { fillUsage } from "@/lib/ai-budget";
import { authenticate } from "@/lib/auth";
import { createLabelProvider, reserveCallIn } from "@/lib/capture-provider";
import { handleLabel } from "@/lib/label-handler";

// One or two photos; the free tier has taken up to about 25 seconds on images.
export const maxDuration = 60;

let provider: LabelProvider | undefined;

const providerEnv = () => ({
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_LABEL_MODEL: process.env.GEMINI_LABEL_MODEL,
});

function labelProvider(): LabelProvider {
  return (provider ??= createLabelProvider(providerEnv()));
}

export async function POST(request: Request) {
  return handleLabel(request, {
    authenticate,
    reserveCall: reserveCallIn(providerEnv()),
    fillUsage,
    read: (input) => labelProvider()(input),
  });
}
