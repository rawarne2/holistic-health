import Anthropic from "@anthropic-ai/sdk";
import { estimateCostUsd, parseCapture } from "../src/index";

const text = process.argv[2] ?? "two scrambled eggs and a slice of wheat toast";
const result = await parseCapture(new Anthropic(), { text });

console.log(JSON.stringify(result.draft, null, 2));
console.log(
  `model: ${result.model} | tokens in/out: ${result.usage.input_tokens}/${result.usage.output_tokens} | cost USD: ${estimateCostUsd(result.model, result.usage)}`,
);
