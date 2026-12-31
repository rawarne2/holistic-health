import type { Food, Portion } from "./food";
import { parsePortionLabel } from "./tray";

/** Sizes you count without a noun: "2 medium". They have no plural. */
const SIZES = new Set(["small", "medium", "large", "extra large", "jumbo", "whole"]);

/**
 * Units whose singular and plural are certain. Any other word is left as it was written, so a label
 * never says "2 fishs" or "1 berrie".
 */
const UNITS = new Map<string, { one: string; many: string }>();
for (const one of ["tbsp", "tsp"]) UNITS.set(one, { one, many: one });
for (const one of [
  "apple", "bagel", "bag", "ball", "banana", "bar", "biscuit", "bottle", "bowl", "bun", "burger", "burrito", "can",
  "carton", "clove", "container", "cookie", "cracker", "cup", "donut", "doughnut", "drumstick", "egg", "fillet",
  "handful", "jar", "link", "meatball", "muffin", "mug", "nugget", "orange", "pack", "package", "packet", "pancake",
  "piece", "plate", "roll", "sausage", "scoop", "serving", "slice", "stalk", "stick", "strip", "tablespoon", "taco",
  "teaspoon", "thigh", "tortilla", "tub", "waffle", "wedge", "wing",
]) {
  const unit = { one, many: `${one}s` };
  UNITS.set(unit.one, unit).set(unit.many, unit);
}
for (const one of ["box", "glass", "pouch", "sandwich"]) {
  const unit = { one, many: `${one}es` };
  UNITS.set(unit.one, unit).set(unit.many, unit);
}
UNITS.set("patty", { one: "patty", many: "patties" }).set("patties", { one: "patty", many: "patties" });

/** "slices" -> slice and slices, "large eggs" -> large egg and large eggs; null when the words are not certain. */
function countedUnit(text: string): { one: string; many: string } | null {
  const words = text.trim().toLowerCase().split(/\s+/);
  const whole = words.join(" ");
  if (SIZES.has(whole)) return { one: whole, many: whole };
  const size = words.slice(0, -1).join(" ");
  const unit = UNITS.get(words[words.length - 1]!);
  if (!unit || (size !== "" && !SIZES.has(size))) return null;
  const prefix = size === "" ? "" : `${size} `;
  return { one: `${prefix}${unit.one}`, many: `${prefix}${unit.many}` };
}

const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Within 1%, or half a gram for small portions: logged amounts are rounded. */
const sameAmount = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.5, 0.01 * b);

/**
 * The portion a food was last logged with, as one portion and how many of it: "3 large" at 150 g is
 * "1 large" of 50 g, 3 times. One of the food's `own` portions is used when it is the same. A label
 * whose count cannot be split off safely ("2 slices of bread") is one portion as it stands. Null when
 * the label is only an amount ("118 g") or a bare number.
 */
export function lastPortion(
  label: string,
  amount: number,
  unit: "g" | "ml",
  own: Portion[],
): { portion: Portion; quantity: number } | null {
  if (!(Number.isFinite(amount) && amount > 0)) return null;
  const text = label.trim();
  const named = (name: string) => own.find((portion) => sameLabel(portion.label, name));

  const exact = named(text);
  if (exact) return { portion: exact, quantity: 1 };

  const times = parsePortionLabel(text);
  if (times) {
    const portion = named(times.portion) ?? { label: times.portion, amount: amount / times.quantity };
    return { portion, quantity: times.quantity };
  }

  const isAmount = new RegExp(`^\\d+(\\.\\d+)?\\s*${unit}$`, "i").test(text);
  if (text === "" || isAmount || /^\d+(\.\d+)?$/.test(text) || /^0+(\.0+)? /.test(text)) return null;

  const whole = { portion: { label: text, amount }, quantity: 1 };
  const counted = /^(\d+(?:\.\d+)?) +(.+)$/.exec(text);
  const words = counted ? countedUnit(counted[2]!) : null;
  if (!counted || !words) return whole;
  const quantity = Number.parseFloat(counted[1]!);
  const one = { label: `1 ${words.one}`, amount: amount / quantity };
  const mine = named(one.label);
  if (!mine) return { portion: one, quantity };
  return sameAmount(mine.amount * quantity, amount) ? { portion: mine, quantity } : whole;
}

/**
 * How a number of portions reads: "1 medium" twice is "2 medium", "1 slice" twice "2 slices". Where
 * the words are not certain it stays "2 x 1 cup, chopped".
 */
export function portionText(label: string, quantity: number): string {
  if (quantity === 1) return label;
  const words = /^1 /.test(label) ? countedUnit(label.slice(2)) : null;
  return words ? `${quantity} ${quantity > 1 ? words.many : words.one}` : `${quantity} x ${label}`;
}

/** How many of the portion called `name` a label says, or null when it is about something else. */
function countOf(name: string, label: string): number | null {
  if (sameLabel(label, name)) return 1;
  const times = parsePortionLabel(label);
  if (times) return sameLabel(times.portion, name) ? times.quantity : null;
  const counted = /^(\d+(?:\.\d+)?) +(.+)$/.exec(label.trim());
  const words = counted ? countedUnit(counted[2]!) : null;
  const quantity = Number(counted?.[1]);
  return words && quantity > 0 && sameLabel(`1 ${words.one}`, name) ? quantity : null;
}

/**
 * An amount last logged, for a food whose serving may have been corrected since: "2 bars" are two of the serving as it
 * is now. A weight stays that weight; null when it is in the unit the food had before.
 */
export function logAgain<T extends { amount: number; portionLabel: string | null }>(
  last: T,
  food: Pick<Food, "basis_unit" | "serving_label" | "serving_amount">,
): T | null {
  const label = last.portionLabel ?? "";
  const unit = /^\d+(?:\.\d+)? *(g|ml)$/i.exec(label.trim())?.[1]?.toLowerCase();
  if (unit) return unit === food.basis_unit ? last : null;
  const count = food.serving_label && food.serving_amount ? countOf(food.serving_label, label) : null;
  return count === null ? last : { ...last, amount: Math.round(food.serving_amount! * count * 10) / 10 };
}
