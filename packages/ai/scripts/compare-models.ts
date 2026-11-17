import { GoogleGenAI } from "@google/genai";
import { parseCaptureWithGemini } from "../src/index";

// Times one real text capture on several Gemini models. Run from the repo root:
//   npx tsx --env-file=apps/web/.env.local packages/ai/scripts/compare-models.ts [model ...]
const requested = process.argv.slice(2);
const models = requested.length
  ? requested
  : ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash", "gemini-4-hydrogen"];
const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: 120_000 } });
const text = "two scrambled eggs, a slice of wheat toast with butter, and a small orange juice";

const lines = await Promise.all(
  models.map(async (model) => {
    const started = Date.now();
    try {
      const result = await parseCaptureWithGemini(client, { text }, model);
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      const items =
        result.draft.meal?.items.map((item) => `${item.name} ${Math.round(item.kcal)} kcal`).join("; ") ??
        result.draft.kind;
      return `${model}: ${seconds}s | output tokens ${result.usage.output_tokens} | ${items}`;
    } catch (error) {
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      return `${model}: FAILED after ${seconds}s | ${detail}`.slice(0, 260);
    }
  }),
);
for (const line of lines) console.log(line);
