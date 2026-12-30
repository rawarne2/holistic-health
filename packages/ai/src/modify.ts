import { MealItemDraftSchema, normalizeMealItem, type MealItemDraft, type ModifyItemRequest } from "@hh/shared";
import type { TokenUsage } from "./pricing";
import { UnusableAnswerError } from "./spent";

export type ModifyFailureReason = "refusal" | "truncated" | "unparseable";

/** The model answered, but not with a revised item we can use. */
export class ModifyFailedError extends UnusableAnswerError {
  constructor(readonly reason: ModifyFailureReason) {
    super(`Modify failed: ${reason}`);
    this.name = "ModifyFailedError";
  }
}

export type ModifyResult = { draft: MealItemDraft; model: string; usage: TokenUsage };

/** Every provider (Gemini, Claude) is used through this one shape. */
export type ModifyProvider = (input: ModifyItemRequest) => Promise<ModifyResult>;

/** What the model returns: one meal item. It never asks a question; the person already said what changed. */
export const ModifyAnswerSchema = MealItemDraftSchema.omit({ question: true });

const amount = (value: number) => String(Math.round(value * 10) / 10);

/** The item as logged (its words, portion and the numbers for that portion) and the change, as text. */
export function modifyPrompt(input: ModifyItemRequest): string {
  const grams = input.grams !== null && Number.isFinite(input.grams) && input.grams > 0 ? ` (${Math.round(input.grams)} g)` : "";
  const lines = [
    "The item as logged:",
    `Name: "${input.name}"`,
    `Detail: ${input.detail ?? "none"}`,
    ...(input.brand ? [`Brand: ${input.brand}`] : []),
    `Portion: ${`${amount(input.quantity)} ${input.unit}`.trim()}${grams}`,
    `Numbers for this portion: ${Math.round(input.kcal)} kcal, ${amount(input.protein_g)} g protein, ${amount(input.carbs_g)} g carbs, ${amount(input.fat_g)} g fat`,
    "",
    `The change: "${input.instruction}"`,
  ];
  return lines.join("\n");
}

/** Checks the model's answer and tidies it into a meal item with no question. */
export function revisedItemFromAnswer(answer: unknown): MealItemDraft {
  const parsed = ModifyAnswerSchema.safeParse(answer);
  if (!parsed.success) throw new ModifyFailedError("unparseable");
  return normalizeMealItem({ ...parsed.data, question: null });
}
