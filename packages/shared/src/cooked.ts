import { z } from "zod";

export const COOKED_KINDS = ["pasta", "white_rice", "brown_rice", "grains", "oats", "beans_lentils", "popcorn"] as const;
export const CookedKindSchema = z.enum(COOKED_KINDS);
export type CookedKind = z.infer<typeof CookedKindSchema>;

/** What a food stores: a kind, "none" (no Cooked | Dry switch), or null (guess from the name). */
export const StoredCookedKindSchema = z.enum([...COOKED_KINDS, "none"] as const);
export type StoredCookedKind = z.infer<typeof StoredCookedKindSchema>;

/** How an amount was entered: in the label's own state, or cooked (popped). */
export const EnteredAsSchema = z.enum(["as_sold", "cooked"]);
export type EnteredAs = z.infer<typeof EnteredAsSchema>;

/** How a label's serving describes the food as sold. */
export const SoldStateSchema = z.enum(["dry", "uncooked", "unpopped", "drained"]);
export type SoldState = z.infer<typeof SoldStateSchema>;

type KindInfo = {
  /** Shown in the "Cooks like" choice. */
  name: string;
  /** Cooked weight ÷ dry weight. */
  ratio: number;
  /** Grams in one cup cooked (popped for popcorn), from USDA. */
  cupGrams: number;
};

export const COOKED_KIND_INFO: Record<CookedKind, KindInfo> = {
  pasta: { name: "Pasta", ratio: 2.25, cupGrams: 140 },
  white_rice: { name: "White rice", ratio: 3.0, cupGrams: 158 },
  brown_rice: { name: "Brown rice", ratio: 2.7, cupGrams: 202 },
  grains: { name: "Other grains", ratio: 2.8, cupGrams: 185 },
  oats: { name: "Oats", ratio: 2.5, cupGrams: 234 },
  beans_lentils: { name: "Beans and lentils", ratio: 2.4, cupGrams: 198 },
  // Popping barely changes the weight; 1 cup popped is USDA's air-popped cup.
  popcorn: { name: "Popcorn", ratio: 1.0, cupGrams: 8 },
};

/** Dry staples have at least this many kcal per 100 g; cooked or precooked versions have far fewer. */
const DRY_MIN_KCAL = 250;

/** Products made from these staples that are not cooked from dry. */
const NOT_COOKED_FROM_DRY = /\b(flour|milk|bars?|cookies?|crackers?|cakes?|cereal|granola|chips?|krispies|puffs?|snacks?)\b/;

// Order matters: popcorn before anything with "corn", pasta before rice ("rice noodles"), brown rice before rice.
const KEYWORDS: [CookedKind, RegExp][] = [
  ["popcorn", /\bpop(ping)?\s?corn\b/],
  ["pasta", /\b(pasta|spaghetti|penne|macaroni|rotini|fusilli|linguine|fettuccine|rigatoni|farfalle|orzo|lasagna|ziti|noodles?|elbows?)\b/],
  ["brown_rice", /\bbrown rice\b/],
  ["white_rice", /\b(rice|jasmine|basmati)\b/],
  ["grains", /\b(quinoa|couscous|barley|bulgur|farro|millet|freekeh)\b/],
  ["oats", /\b(oats?|oatmeal|porridge)\b/],
  ["beans_lentils", /\b(lentils?|beans?|chickpeas?|garbanzos?|split peas)\b/],
];

/** The kind a food's name suggests, or null. Popcorn needs no calorie check; the others must look dry. */
export function guessCookedKind(name: string, kcalPer100: number): CookedKind | null {
  const text = name.toLowerCase();
  for (const [kind, pattern] of KEYWORDS) {
    if (!pattern.test(text)) continue;
    if (kind === "popcorn") return kind;
    if (NOT_COOKED_FROM_DRY.test(text) || kcalPer100 < DRY_MIN_KCAL) return null;
    return kind;
  }
  return null;
}

/** The kind in effect for a food: its stored choice, else a guess from its name. */
export function resolveCookedKind(
  stored: StoredCookedKind | null | undefined,
  name: string,
  kcalPer100: number,
): CookedKind | null {
  if (stored === "none") return null;
  return stored ?? guessCookedKind(name, kcalPer100);
}

/** The "Cooks like" choice to start from when saving a food. Drained food is eaten as sold. */
export function prefillCookedKind(soldState: SoldState | null, name: string, kcalPer100: number): StoredCookedKind {
  if (soldState === "drained") return "none";
  return guessCookedKind(name, kcalPer100) ?? "none";
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const trim = (value: number) => String(round1(value));

export function dryFromCooked(kind: CookedKind, cookedAmount: number): number {
  return round1(cookedAmount / COOKED_KIND_INFO[kind].ratio);
}

export function cookedFromDry(kind: CookedKind, dryAmount: number): number {
  return round1(dryAmount * COOKED_KIND_INFO[kind].ratio);
}

/** "Cooked | Dry", or "Popped | Unpopped" for popcorn. */
export function modeNames(kind: CookedKind): { cooked: string; asSold: string } {
  return kind === "popcorn" ? { cooked: "Popped", asSold: "Unpopped" } : { cooked: "Cooked", asSold: "Dry" };
}

const cookedWord = (kind: CookedKind) => (kind === "popcorn" ? "popped" : "cooked");

/** "1 cup cooked", "0.5 cup cooked", "4 cups popped". */
export function cupLabel(kind: CookedKind, cups: number): string {
  return `${trim(cups)} ${cups > 1 ? "cups" : "cup"} ${cookedWord(kind)}`;
}

/** The cooked portion offered in Cooked mode; its amount is in cooked grams. */
export function cupPortion(kind: CookedKind): { label: string; amount: number } {
  return { label: cupLabel(kind, 1), amount: COOKED_KIND_INFO[kind].cupGrams };
}

/**
 * The tray label for an amount entered cooked, showing what the label is counted at:
 * "1 cup cooked (62 g dry)", "150 g cooked (67 g dry)", "4 cups popped (32 g)", "32 g popped".
 */
export function cookedEntryLabel(
  kind: CookedKind,
  entry: { cups: number } | { cookedAmount: number },
  dryAmount: number,
  unit: "g" | "ml",
): string {
  const dry = `${Math.round(dryAmount)} ${unit}`;
  if ("cups" in entry) return `${cupLabel(kind, entry.cups)} (${kind === "popcorn" ? dry : `${dry} dry`})`;
  const what = `${Math.round(entry.cookedAmount)} ${unit} ${cookedWord(kind)}`;
  return kind === "popcorn" ? what : `${what} (${dry} dry)`;
}

/** The number of cups in a cooked label ("2 cups cooked (…)"), or null. */
export function parseCookedCups(label: string): number | null {
  const match = /^(\d+(?:\.\d+)?) cups? (cooked|popped)\b/.exec(label.trim());
  return match ? Number.parseFloat(match[1]) : null;
}
