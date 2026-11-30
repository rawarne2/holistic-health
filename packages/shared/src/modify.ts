import { z } from "zod";

import { MealItemDraftSchema } from "./capture";
import { trayItemFromCapture } from "./capture-tray";
import { MATCH_RULE, RematchResponseSchema, type MatchRule } from "./match";
import { eatenAmount, itemNutrients, type TrayItem } from "./tray";

const NAME_MAX = 200;
const DETAIL_MAX = 500;
const UNIT_MAX = 100;
export const INSTRUCTION_MAX = 500;

/**
 * What the app sends `POST /api/modify-item`: the item as you see it (its words, its portion, and
 * the numbers for that portion) and the change you described.
 */
export const ModifyItemRequestSchema = z.object({
  name: z.string().trim().min(1).max(NAME_MAX),
  detail: z.string().max(DETAIL_MAX).nullable(),
  brand: z.string().max(NAME_MAX).nullable(),
  quantity: z.number(),
  unit: z.string().max(UNIT_MAX),
  grams: z.number().nullable(),
  kcal: z.number().nonnegative(),
  protein_g: z.number().nonnegative(),
  carbs_g: z.number().nonnegative(),
  fat_g: z.number().nonnegative(),
  instruction: z.string().trim().min(1).max(INSTRUCTION_MAX),
});
export type ModifyItemRequest = z.infer<typeof ModifyItemRequestSchema>;

/**
 * What `POST /api/modify-item` returns: the AI's revised item, the database candidates for its
 * search terms, and the AI's pick among them (see `RematchResponseSchema`).
 */
export const ModifyItemResponseSchema = RematchResponseSchema.extend({ draft: MealItemDraftSchema });
export type ModifyItemResponse = z.infer<typeof ModifyItemResponseSchema>;

/** "2 x 1 large" -> 2 and "x 1 large", "150 g" -> 150 and "g", "bowl" -> 1 and "bowl". */
function splitPortion(label: string): { quantity: number; unit: string } {
  const match = /^(\d+(?:\.\d+)?)\s*(.*)$/.exec(label.trim());
  const quantity = match ? Number.parseFloat(match[1]) : Number.NaN;
  if (match && quantity > 0) return { quantity, unit: match[2] };
  return { quantity: 1, unit: label.trim() };
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const clip = (text: string, max: number) => text.slice(0, max);

/** The request to revise `item` as you described, cut to the request's limits. */
export function modifyItemRequest(item: TrayItem, instruction: string): ModifyItemRequest {
  const portion = splitPortion(item.portionLabel);
  return {
    name: clip(item.name, NAME_MAX),
    detail: item.detail === null ? null : clip(item.detail, DETAIL_MAX),
    brand: item.brand === null ? null : clip(item.brand, NAME_MAX),
    quantity: portion.quantity,
    unit: clip(portion.unit, UNIT_MAX),
    grams: round1(eatenAmount(item)),
    ...itemNutrients(item),
    instruction: clip(instruction.trim(), INSTRUCTION_MAX),
  };
}

/**
 * The item as the AI revised it, under the same key and capture id: the AI's pick among the
 * candidates (portioned from the revised quantity, unit and grams), or, for a null pick, the
 * revised estimate at the revised weight; when the re-rank failed, the match rule decides. Its
 * capture info is the revised item's, so Change match keeps working; an item from no capture gets
 * capture info without an id, so it is still saved to no capture. Any question is dropped: you
 * already said what changed. Null when there is neither a food nor a usable estimate.
 */
export function applyModifiedItem(item: TrayItem, response: ModifyItemResponse, rule: MatchRule = MATCH_RULE): TrayItem | null {
  const draft = { ...response.draft, question: null };
  const pick = response.reranked ? response.pick : undefined;
  return trayItemFromCapture(draft, response.candidates, item.key, item.capture?.captureId ?? null, rule, pick);
}
