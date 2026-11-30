import type { ItemQuestion, MealItemDraft } from "./capture";
import { COOKED_KIND_INFO, cookedFromDry, parseCookedCups, resolveCookedKind, type CookedKind, type EnteredAs } from "./cooked";
import { mealTypeForHour, nutrientsFor, sumNutrients, type Food, type MealType, type Nutrients, type Per100 } from "./food";
import type { MatchCandidate } from "./match";

export type NumbersFrom = "database" | "label" | "estimate";

/** One item waiting in the meal tray. It carries its own per-100 numbers, so it never needs its food again. */
export type TrayItem = {
  /** A local id for lists and edits; not stored. */
  key: string;
  foodId: string | null;
  name: string;
  detail: string | null;
  brand: string | null;
  basisUnit: "g" | "ml";
  per100: Per100;
  /** Grams or millilitres. */
  amount: number;
  portionLabel: string;
  numbersFrom: NumbersFrom;
  /** How the amount was entered. Absent on trays saved before slice 4, which means "as_sold". */
  enteredAs?: EnteredAs;
  /** The food's cooks-like kind when it was added; null or absent means no Cooked | Dry switch. */
  cookedKind?: CookedKind | null;
  /** Set on items from an AI capture. */
  capture?: CaptureInfo;
  /** A re-logged item that was stored as generic. */
  isGeneric?: boolean;
};

/** The answer the app adds to every question. */
export const NOT_SURE = "Not sure";

/** What an item from an AI capture remembers, so it can be re-matched, questioned, and saved back to its capture. */
export type CaptureInfo = {
  captureId: string | null;
  /** The AI's portion, so a new match can be portioned again. */
  quantity: number;
  unit: string;
  grams: number | null;
  packaged: boolean;
  question: ItemQuestion | null;
  /** The answer you tapped (a label, or NOT_SURE); null while unanswered. */
  answer: string | null;
  /** The best database foods for this item, best first (the latest re-match's, after an answer). */
  candidates: MatchCandidate[];
  /** The matched food as the database names it ("Bread, whole-wheat, toasted"); null for an estimate. */
  matchedName: string | null;
  /**
   * The AI's own numbers per 100 g, used when an answer leaves no database food that fits; null
   * when they were unusable. Absent on trays saved before it was kept.
   */
  estimate?: Per100 | null;
};

/** Generic: a captured item whose question went unanswered or was answered Not sure, or a re-logged item stored as generic. */
export function isGenericItem(item: TrayItem): boolean {
  if (!item.capture) return item.isGeneric === true;
  return item.capture.question !== null && (item.capture.answer === null || item.capture.answer === NOT_SURE);
}

/** A meal item as it comes back from the database. */
export type LoggedItem = {
  food_id: string | null;
  name: string;
  detail: string | null;
  brand: string | null;
  amount: number;
  basis_unit: "g" | "ml";
  portion_label: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  numbers_from: NumbersFrom;
  entered_as?: EnteredAs;
  cooked_kind?: CookedKind | null;
  is_generic?: boolean;
};

/** What the tray is working on. `eatenAt` and `mealType` stay null until you choose them. */
export type TrayState = {
  items: TrayItem[];
  /** ISO time; null means "now". */
  eatenAt: string | null;
  /** null means "guess from the time eaten". */
  mealType: MealType | null;
  /** Set while editing a logged meal. */
  editingMealId: string | null;
};

export const emptyTray: TrayState = { items: [], eatenAt: null, mealType: null, editingMealId: null };

/** Per-100 numbers worked back from logged values keep 4 decimals, so logging them again gives the same numbers. */
const round4 = (value: number) => Math.round(value * 1e4) / 1e4;

export function trayItemFromFood(
  food: Food,
  amount: number,
  portionLabel: string,
  key: string,
  enteredAs: EnteredAs = "as_sold",
): TrayItem {
  const cookedKind = resolveCookedKind(food.cooked_kind, food.name, food.kcal_per_100);
  return {
    key,
    foodId: food.id,
    name: food.name,
    detail: food.detail,
    brand: food.brand,
    basisUnit: food.basis_unit,
    per100: {
      kcal_per_100: food.kcal_per_100,
      protein_g_per_100: food.protein_g_per_100,
      carbs_g_per_100: food.carbs_g_per_100,
      fat_g_per_100: food.fat_g_per_100,
    },
    amount,
    portionLabel,
    // Your own foods carry numbers you took from a label; shared foods come from the database.
    numbersFrom: food.source === "label" || food.source === "manual" ? "label" : "database",
    cookedKind,
    // "Cooked" means nothing without a kind to convert with.
    enteredAs: cookedKind ? enteredAs : "as_sold",
  };
}

/** Splits a label like "2 x 1 large" (`${quantity} x ${portion}`) into its quantity and portion name; null for anything else, like "100 g". */
export function parsePortionLabel(label: string): { quantity: number; portion: string } | null {
  const match = /^(\d+(?:\.\d+)?) x (.+)$/.exec(label.trim());
  if (!match) return null;
  const quantity = Number.parseFloat(match[1]);
  return quantity > 0 ? { quantity, portion: match[2] } : null;
}

export function trayItemFromLogged(item: LoggedItem, key: string): TrayItem {
  if (!(item.amount > 0)) throw new Error("A logged item needs an amount above 0");
  const factor = 100 / item.amount;
  return {
    key,
    foodId: item.food_id,
    name: item.name,
    detail: item.detail,
    brand: item.brand,
    basisUnit: item.basis_unit,
    per100: {
      kcal_per_100: round4(item.kcal * factor),
      protein_g_per_100: round4(item.protein_g * factor),
      carbs_g_per_100: round4(item.carbs_g * factor),
      fat_g_per_100: round4(item.fat_g * factor),
    },
    amount: item.amount,
    portionLabel: item.portion_label ?? `${item.amount} ${item.basis_unit}`,
    numbersFrom: item.numbers_from,
    enteredAs: item.entered_as ?? "as_sold",
    cookedKind: item.cooked_kind ?? null,
    ...(item.is_generic ? { isGeneric: true } : {}),
  };
}

/** Grams to log for a recognised item whose weight the AI could not give. */
const NOMINAL_GRAMS = 100;

/** A positive, finite weight, or null. */
export function validGrams(grams: number | null): number | null {
  return grams !== null && Number.isFinite(grams) && grams > 0 ? grams : null;
}

/** "1 cup", "0.5 bowl", or just the unit or the weight when the quantity is missing. */
export function draftPortionLabel(item: Pick<MealItemDraft, "quantity" | "unit">, amount: number): string {
  const unit = item.unit.trim();
  const quantity =
    Number.isFinite(item.quantity) && item.quantity > 0 ? String(Math.round(item.quantity * 100) / 100) : "";
  const label = [quantity, unit].filter(Boolean).join(" ");
  return label || `${amount} g`;
}

/**
 * A recognised item as an estimate: the AI's per-100 g numbers at the eaten weight, or a nominal
 * 100 g when it gave none. Null when the estimate is unusable (negative or not finite).
 */
export function estimateTrayItem(item: MealItemDraft, key: string): TrayItem | null {
  const estimate = item.estimate_per_100;
  const numbers = [estimate.kcal, estimate.protein_g, estimate.carbs_g, estimate.fat_g];
  if (!numbers.every(Number.isFinite) || numbers.some((value) => value < 0)) return null;
  const amount = validGrams(item.grams) ?? NOMINAL_GRAMS;
  return {
    key,
    foodId: null,
    name: item.name.trim() || "Food",
    detail: item.detail,
    brand: item.brand,
    basisUnit: "g",
    per100: {
      kcal_per_100: round4(estimate.kcal),
      protein_g_per_100: round4(estimate.protein_g),
      carbs_g_per_100: round4(estimate.carbs_g),
      fat_g_per_100: round4(estimate.fat_g),
    },
    amount,
    portionLabel: draftPortionLabel(item, amount),
    numbersFrom: "estimate",
  };
}

/** "1 item", "3 items": a count of things to log, never called a meal. */
export function itemCountLabel(count: number): string {
  return `${count} ${count === 1 ? "item" : "items"}`;
}

/**
 * The item in your own words: a trimmed name (a blank one keeps the old name) and a trimmed detail
 * (blank clears it). Where its numbers came from is unchanged.
 */
export function withEditedText(item: TrayItem, text: { name: string; detail: string }): TrayItem {
  const name = text.name.trim() || item.name;
  const detail = text.detail.trim() || null;
  return { ...item, name, detail };
}

const usableNumber = (value: number) => Number.isFinite(value) && value >= 0;

/**
 * A portion's numbers as per-100 numbers of the basis unit, to 4 decimals. Null when the amount is
 * not above 0 or a number is negative or not finite.
 */
export function per100FromPortion(numbers: Nutrients, amount: number): Per100 | null {
  const values = [numbers.kcal, numbers.protein_g, numbers.carbs_g, numbers.fat_g];
  if (!(Number.isFinite(amount) && amount > 0) || !values.every(usableNumber)) return null;
  const factor = 100 / amount;
  return {
    kcal_per_100: round4(numbers.kcal * factor),
    protein_g_per_100: round4(numbers.protein_g * factor),
    carbs_g_per_100: round4(numbers.carbs_g * factor),
    fat_g_per_100: round4(numbers.fat_g * factor),
  };
}

/**
 * The item with numbers you typed for its current portion. They are yours now: no database food,
 * counted as an estimate, and a capture no longer names a matched food (it stays, so the item is
 * still saved back to its capture). Numbers it cannot use leave the item unchanged.
 */
export function withEditedNumbers(item: TrayItem, numbers: Nutrients): TrayItem {
  const per100 = per100FromPortion(numbers, item.amount);
  if (!per100) return item;
  return {
    ...item,
    foodId: null,
    numbersFrom: "estimate",
    per100,
    ...(item.capture ? { capture: { ...item.capture, matchedName: null } } : {}),
  };
}

export function itemNutrients(item: TrayItem): Nutrients {
  return nutrientsFor(item.per100, item.amount);
}

export function trayTotals(items: TrayItem[]): Nutrients {
  return sumNutrients(items.map(itemNutrients));
}

/** The rows `save_meal` expects, in tray order. */
export function mealItemRows(items: TrayItem[]): LoggedItem[] {
  return items.map((item) => ({
    food_id: item.foodId,
    name: item.name,
    detail: item.detail,
    brand: item.brand,
    amount: item.amount,
    basis_unit: item.basisUnit,
    portion_label: item.portionLabel,
    ...itemNutrients(item),
    numbers_from: item.numbersFrom,
    entered_as: item.enteredAs ?? "as_sold",
    cooked_kind: item.cookedKind ?? null,
    is_generic: isGenericItem(item),
  }));
}

type SignatureItem = { food_id: string | null; amount: number; name: string };

/** Two meals with the same foods and amounts, in any order, share a signature. */
export function mealSignature(items: SignatureItem[]): string {
  return items
    .map((item) => `${item.food_id ?? `name:${item.name.toLowerCase()}`}@${item.amount}`)
    .sort()
    .join("|");
}

/** Meals newest first, with any meal identical to a newer one left out. */
export function uniqueMeals<M extends { meal_items: SignatureItem[] }>(meals: M[]): M[] {
  const seen = new Set<string>();
  return meals.filter((meal) => {
    const signature = mealSignature(meal.meal_items);
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
}

/**
 * The weight you ate, as the item now stands: for a food that cooks, its amount is the dry weight,
 * so this is the cooked weight (exact for "2 cups cooked", else worked back from the dry amount).
 */
export function eatenAmount(item: TrayItem): number {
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

/** A food as the database names it: "Bread, whole-wheat, toasted". */
export function matchedFoodName(food: { name: string; detail: string | null }): string {
  return food.detail ? `${food.name}, ${food.detail}` : food.name;
}

/**
 * The new item in the old one's place: its own food, numbers and portion, under the old key. An AI
 * item's capture stays, matched to the new food, so the item is still saved back to its capture. A
 * scanned food is exact, so its question goes (it is not generic and cannot be re-matched away), and
 * its portion becomes the one a later Change match portions from.
 */
function replaced(old: TrayItem, item: TrayItem): TrayItem {
  if (!old.capture) return { ...item, key: old.key };
  const capture: CaptureInfo = { ...old.capture, question: null, answer: null, matchedName: matchedFoodName(item) };
  return rememberEditedPortion({ ...item, key: old.key, capture });
}

export type TrayAction =
  | { type: "add"; items: TrayItem[] }
  | { type: "update"; item: TrayItem }
  | { type: "remove"; key: string }
  /**
   * Swap an item for another (an estimate for a scanned food), keeping its place and, for an AI
   * item, its capture; add it if the old one is gone.
   */
  | { type: "replace"; key: string; item: TrayItem }
  | { type: "setEatenAt"; eatenAt: string }
  | { type: "setMealType"; mealType: MealType }
  | { type: "edit"; mealId: string; eatenAt: string; mealType: MealType; items: TrayItem[] }
  /** Stop editing a logged meal but keep what is in the tray, so it saves as a new meal. */
  | { type: "detach" }
  | { type: "clear" }
  | { type: "restore"; state: TrayState };

export function trayReducer(state: TrayState, action: TrayAction): TrayState {
  switch (action.type) {
    case "add":
      return { ...state, items: [...state.items, ...action.items] };
    case "update":
      return { ...state, items: state.items.map((item) => (item.key === action.item.key ? action.item : item)) };
    case "remove":
      return { ...state, items: state.items.filter((item) => item.key !== action.key) };
    case "replace":
      return state.items.some((item) => item.key === action.key)
        ? { ...state, items: state.items.map((item) => (item.key === action.key ? replaced(item, action.item) : item)) }
        : { ...state, items: [...state.items, action.item] };
    case "setEatenAt":
      return { ...state, eatenAt: action.eatenAt };
    case "setMealType":
      return { ...state, mealType: action.mealType };
    case "edit":
      return { items: action.items, eatenAt: action.eatenAt, mealType: action.mealType, editingMealId: action.mealId };
    case "detach":
      return { ...state, editingMealId: null };
    case "clear":
      return emptyTray;
    case "restore":
      return action.state;
  }
}

/** The time the meal will be logged at. */
export function resolvedEatenAt(state: TrayState, now: Date): Date {
  return state.eatenAt ? new Date(state.eatenAt) : now;
}

/** The meal label: the one you chose, else a guess from the time eaten. */
export function resolvedMealType(state: TrayState, now: Date): MealType {
  return state.mealType ?? mealTypeForHour(resolvedEatenAt(state, now).getHours());
}
