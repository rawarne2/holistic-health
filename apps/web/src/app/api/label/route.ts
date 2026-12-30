import type { LabelProvider } from "@hh/ai";
import { overDailyBudget } from "@/lib/ai-budget";
import { authenticate } from "@/lib/auth";
import { createLabelProvider } from "@/lib/capture-provider";
import { handleLabel } from "@/lib/label-handler";
import { recordUsage } from "@/lib/usage";

// One or two photos; the free tier has taken up to about 25 seconds on images.
export const maxDuration = 60;

let provider: LabelProvider | undefined;

function labelProvider(): LabelProvider {
  return (provider ??= createLabelProvider({
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_LABEL_MODEL: process.env.GEMINI_LABEL_MODEL,
  }));
}

export async function POST(request: Request) {
  return handleLabel(request, {
    authenticate,
    recordUsage,
    overBudget: overDailyBudget,
    read: (input) => labelProvider()(input),
  });
}
