import { readFileSync } from "node:fs";
import { GoogleGenAI } from "@google/genai";
import { estimateCostUsd, readLabelWithGemini, GEMINI_LABEL_MODEL } from "../src/index";

// Reads one nutrition label photo with Gemini and prints what it found, how long it took, and
// what it would cost at list price. Run from the repo root:
//   npx tsx --env-file=apps/web/.env.local packages/ai/scripts/measure-label.ts label.jpg [front.jpg] [--model gemini-3.6-flash]
const args = process.argv.slice(2);
const modelFlag = args.indexOf("--model");
const model = modelFlag === -1 ? GEMINI_LABEL_MODEL : args[modelFlag + 1];
const files = modelFlag === -1 ? args : args.filter((_, index) => index !== modelFlag && index !== modelFlag + 1);
if (files.length === 0) {
  console.error("Usage: measure-label.ts <label photo> [front photo] [--model <model>]");
  process.exit(1);
}

const photo = (path: string) => ({ media_type: "image/jpeg" as const, data: readFileSync(path).toString("base64") });
const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: 60_000 } });

const started = Date.now();
try {
  const result = await readLabelWithGemini(
    client,
    { label: photo(files[0]), ...(files[1] ? { front: photo(files[1]) } : {}) },
    model,
  );
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  for (const [field, value] of Object.entries(result.draft)) {
    console.log(`${field.padEnd(24)} ${typeof value === "object" && value ? JSON.stringify(value) : (value ?? "(not read)")}`);
  }
  console.log(
    `\n${model}: ${seconds}s | tokens in/out ${result.usage.input_tokens}/${result.usage.output_tokens} | list-price cost $${estimateCostUsd(result.model, result.usage)?.toFixed(5) ?? "unknown"}`,
  );
} catch (error) {
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`${model}: FAILED after ${seconds}s: ${error instanceof Error ? `${error.name} ${error.message}` : String(error)}`);
}
