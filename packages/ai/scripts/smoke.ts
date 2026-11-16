import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { estimateCostUsd, parseCaptureWithClaude, parseCaptureWithGemini } from "../src/index";

// One real call to the configured AI provider. Run from the repo root:
//   npx tsx --env-file=apps/web/.env.local packages/ai/scripts/smoke.ts "two eggs and toast"
const text = process.argv[2] ?? "two scrambled eggs and a slice of wheat toast";
const result =
  process.env.AI_PROVIDER === "claude"
    ? await parseCaptureWithClaude(new Anthropic(), { text })
    : await parseCaptureWithGemini(
        new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }),
        { text },
        process.env.GEMINI_MODEL || undefined,
      );

console.log(JSON.stringify(result.draft, null, 2));
console.log(
  `model: ${result.model} | tokens in/out: ${result.usage.input_tokens}/${result.usage.output_tokens} | list-price cost USD: ${estimateCostUsd(result.model, result.usage)}`,
);
