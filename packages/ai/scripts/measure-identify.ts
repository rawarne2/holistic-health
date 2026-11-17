import { GoogleGenAI, type ThinkingLevel } from "@google/genai";
import { CaptureDraftSchema } from "@hh/shared";
import { z } from "zod";
import { CAPTURE_SYSTEM_PROMPT } from "../src/prompts/capture-system";

// Measures how long a text capture takes when the AI does the whole job (names, portions and
// nutrition numbers) versus only naming foods and estimating grams, at each thinking level.
// Run from the repo root:
//   npx tsx --env-file=apps/web/.env.local packages/ai/scripts/measure-identify.ts
const model = process.env.GEMINI_MODEL || "gemini-3.6-flash";
const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: 60_000 } });

const inputs = [
  "two eggs and toast",
  "chicken burrito bowl with rice, black beans, salsa and guac",
  "a bowl of oatmeal with banana and peanut butter",
];

const IdentifySchema = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      search_terms: z.string(),
      grams: z.number(),
      confidence: z.enum(["low", "medium", "high"]),
    }),
  ),
});

const IDENTIFY_PROMPT = `You turn a note about a meal into a list of foods for a nutrition database lookup. List each distinct food or drink as its own item. Name it as specifically as the note allows (variety, preparation, brand). Give short search terms that would find it in a food database, and estimate the portion in grams. Do not estimate calories or nutrients. Only list what the note states.`;

const variants = [
  { label: "full draft (names + portions + nutrition)", system: CAPTURE_SYSTEM_PROMPT, schema: z.toJSONSchema(CaptureDraftSchema) },
  { label: "identify only (names + grams)", system: IDENTIFY_PROMPT, schema: z.toJSONSchema(IdentifySchema) },
];
const levels = ["MINIMAL", "LOW", "MEDIUM", "HIGH"] as const;

async function once(variant: (typeof variants)[number], level: (typeof levels)[number], text: string) {
  const started = Date.now();
  try {
    const response = await client.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text }] }],
      config: {
        systemInstruction: variant.system,
        responseMimeType: "application/json",
        responseJsonSchema: variant.schema,
        thinkingConfig: { thinkingLevel: level as ThinkingLevel },
      },
    });
    const usage = response.usageMetadata;
    return {
      seconds: (Date.now() - started) / 1000,
      thinking: usage?.thoughtsTokenCount ?? 0,
      output: usage?.candidatesTokenCount ?? 0,
      sample: (response.text ?? "").replace(/\s+/g, " ").slice(0, 150),
    };
  } catch (error) {
    return { seconds: (Date.now() - started) / 1000, error: error instanceof Error ? error.message.slice(0, 80) : String(error) };
  }
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const average = (values: number[]) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);

console.log(`model: ${model}, ${inputs.length} text inputs per row`);
for (const variant of variants) {
  for (const level of levels) {
    const runs = await Promise.all(inputs.map((text) => once(variant, level, text)));
    const ok = runs.filter((run) => !("error" in run)) as { seconds: number; thinking: number; output: number; sample: string }[];
    const failed = runs.length - ok.length;
    if (ok.length === 0) {
      console.log(`${variant.label} | ${level}: all ${failed} failed (${(runs[0] as { error: string }).error})`);
      continue;
    }
    console.log(
      `${variant.label} | ${level}: median ${median(ok.map((run) => run.seconds)).toFixed(1)}s, slowest ${Math.max(...ok.map((run) => run.seconds)).toFixed(1)}s, thinking tokens ~${average(ok.map((run) => run.thinking))}, answer tokens ~${average(ok.map((run) => run.output))}${failed ? `, ${failed} failed` : ""}`,
    );
    if (level === "LOW") console.log(`    sample: ${ok[0].sample}`);
  }
}
