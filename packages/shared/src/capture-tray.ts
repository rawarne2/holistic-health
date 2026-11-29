import type { MealItemDraft } from "./capture";
import { COOKED_KIND_INFO, cookedFromDry, parseCookedCups } from "./cooked";
import { chooseMatch, MATCH_RULE, portionForCapture, type CaptureResponse, type MatchCandidate, type MatchRule } from "./match";
import { draftPortionLabel, estimateTrayItem, mealItemRows, NOT_SURE, trayItemFromFood, validGrams, type CaptureInfo, type LoggedItem, type TrayItem } from "./tray";

const matchedName = (food: { name: string; detail: string | null }) => (food.detail ? `${food.name}, ${food.detail}` : food.name);

const ZERO = { kcal_per_100: 0, protein_g_per_100: 0, carbs_g_per_100: 0, fat_g_per_100: 0 };

function captureInfo(item: MealItemDraft, candidates: MatchCandidate[], captureId: string | null): CaptureInfo {
  return {
    estimate: estimateTrayItem(item, "")?.per100 ?? null,
    captureId,
    quantity: item.quantity,
    unit: item.unit,
    grams: item.grams,
    packaged: item.packaged,
    question: item.question,
    answer: null,
    candidates,
    matchedName: null,
  };
}

/**
 * Points an item at a database food. Your words (name, detail), the key and the capture stay;
 * the amount is worked out again from the AI's portion (or the item's own weight, if it has no capture).
 */
export function withMatch(item: TrayItem, food: MatchCandidate): TrayItem {
  const size = item.capture ?? { quantity: 0, unit: "", grams: item.amount };
  const portion = portionForCapture(food, size);
  const matched = trayItemFromFood(food, portion.amount, portion.portionLabel, item.key, portion.enteredAs);
  return {
    ...matched,
    name: item.name,
    detail: item.detail,
    brand: item.brand ?? food.brand,
    ...(item.capture ? { capture: { ...item.capture, matchedName: matchedName(food) } } : {}),
  };
}

/**
 * The food to preselect. With an AI pick (`pick` given), the candidate with that id, or none for
 * null or an id not in the list; when that leaves no usable estimate, the match rule decides, so
 * the item is not lost. Without a pick (`undefined`), the match rule decides.
 */
function preselect(candidates: MatchCandidate[], pick: string | null | undefined, rule: MatchRule, hasEstimate: boolean) {
  if (pick === undefined) return chooseMatch(candidates, rule);
  const picked = pick === null ? null : (candidates.find((food) => food.id === pick) ?? null);
  return picked ?? (hasEstimate ? null : chooseMatch(candidates, rule));
}

/**
 * One AI item as a tray item: its preselected match if there is one, else its estimate. Null if
 * neither is usable. `pick` is the AI's choice among the candidates (see `CaptureResponse.picks`).
 */
export function trayItemFromCapture(
  item: MealItemDraft,
  candidates: MatchCandidate[],
  key: string,
  captureId: string | null,
  rule: MatchRule = MATCH_RULE,
  pick?: string | null,
): TrayItem | null {
  const capture = captureInfo(item, candidates, captureId);
  const estimate = estimateTrayItem(item, key);
  const chosen = preselect(candidates, pick, rule, estimate !== null);
  if (chosen) {
    const base: TrayItem = estimate ?? {
      key,
      foodId: null,
      name: item.name,
      detail: item.detail,
      brand: item.brand,
      basisUnit: "g",
      per100: ZERO,
      amount: 100,
      portionLabel: "",
      numbersFrom: "estimate",
    };
    return withMatch({ ...base, capture }, chosen);
  }
  return estimate ? { ...estimate, capture } : null;
}

/**
 * Every meal item of a capture response as a tray item, in order. Workout and unclear drafts give none.
 * With AI picks, each item takes its pick (a missing one counts as null); without, the match rule decides.
 */
export function trayItemsFromCapture(response: CaptureResponse, newKey: () => string, rule: MatchRule = MATCH_RULE): TrayItem[] {
  const items = response.draft.kind === "meal" ? (response.draft.meal?.items ?? []) : [];
  const picks = Array.isArray(response.picks) ? response.picks : null;
  return items.flatMap((item, index) => {
    const pick = picks ? (picks[index] ?? null) : undefined;
    const tray = trayItemFromCapture(item, response.matches[index] ?? [], newKey(), response.capture_id, rule, pick);
    return tray ? [tray] : [];
  });
}

/**
 * The answered item as an estimate: the AI's own numbers (or, with none kept, the current ones) at
 * the weight you ate, with no database food. Key, words and capture stay.
 */
function answeredEstimate(item: TrayItem, capture: CaptureInfo): TrayItem {
  const amount = validGrams(capture.grams) ?? eatenAmount(item);
  return {
    key: item.key,
    foodId: null,
    name: item.name,
    detail: item.detail,
    brand: item.brand,
    basisUnit: "g",
    per100: capture.estimate ?? item.per100,
    amount,
    portionLabel: draftPortionLabel(capture, amount),
    numbersFrom: "estimate",
    capture: { ...capture, matchedName: null },
  };
}

/**
 * Applies a tapped answer. `candidates` are the database foods for the answer's search terms, and
 * `rerank` the AI's choice among them: a pick (a candidate id) takes that food, a null pick (or an
 * id not among them) makes the item an estimate, and no `rerank` (it failed) lets the match rule
 * decide, an estimate when it finds nothing confident. With no estimate kept, the match rule
 * decides instead. The old food is never kept under the new answer. Not sure only records itself.
 */
export function answerQuestion(
  item: TrayItem,
  answerLabel: string,
  candidates: MatchCandidate[],
  rule: MatchRule = MATCH_RULE,
  rerank?: { pick: string | null },
): TrayItem {
  const capture = item.capture;
  if (!capture?.question) return item;
  if (answerLabel === NOT_SURE) return { ...item, capture: { ...capture, answer: NOT_SURE } };
  const answer = capture.question.answers.find((choice) => choice.label === answerLabel);
  if (!answer) return item;
  const answeredCapture: CaptureInfo = { ...capture, answer: answer.label, candidates };
  const answered: TrayItem = { ...item, detail: answer.detail || item.detail, capture: answeredCapture };
  const hasEstimate = capture.estimate != null;
  const chosen = preselect(candidates, rerank?.pick, rule, hasEstimate);
  return chosen ? withMatch(answered, chosen) : answeredEstimate(answered, answeredCapture);
}

/**
 * The weight you ate, as the item now stands: for a food that cooks, its amount is the dry weight,
 * so this is the cooked weight (exact for "2 cups cooked", else worked back from the dry amount).
 */
function eatenAmount(item: TrayItem): number {
  const kind = item.cookedKind;
  if (!kind) return item.amount;
  const cups = item.enteredAs === "cooked" ? parseCookedCups(item.portionLabel) : null;
  return cups !== null ? cups * COOKED_KIND_INFO[kind].cupGrams : cookedFromDry(kind, item.amount);
}

/**
 * Makes the item's current portion the one a later re-match or answer portions from, so the weight
 * you set stays (as a plain weight, since a named portion of another food may weigh something else).
 * Call it after you edit a captured item's portion. Items from no capture come back unchanged.
 */
export function rememberEditedPortion(item: TrayItem): TrayItem {
  if (!item.capture) return item;
  const grams = eatenAmount(item);
  return { ...item, capture: { ...item.capture, quantity: grams, unit: item.basisUnit, grams } };
}

/** Each capture's items in a logged meal, as saved, for `captures.saved`. Items from no capture are left out. */
export function savedByCapture(items: TrayItem[]): { captureId: string; rows: LoggedItem[] }[] {
  const groups = new Map<string, TrayItem[]>();
  for (const item of items) {
    const id = item.capture?.captureId;
    if (id) groups.set(id, [...(groups.get(id) ?? []), item]);
  }
  return [...groups].map(([captureId, group]) => ({ captureId, rows: mealItemRows(group) }));
}
