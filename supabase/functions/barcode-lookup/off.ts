// Maps an Open Food Facts product to a shared food row. No imports and no Deno globals: the
// barcode-lookup Edge Function runs it, and packages/shared/src/off.test.ts tests it.

export type OffFood = {
  source: "open_food_facts";
  source_ref: string;
  barcode: string;
  name: string;
  detail: null;
  brand: string | null;
  basis_unit: "g" | "ml";
  kcal_per_100: number;
  protein_g_per_100: number;
  carbs_g_per_100: number;
  fat_g_per_100: number;
  fiber_g_per_100: number | null;
  sugar_g_per_100: number | null;
  sat_fat_g_per_100: number | null;
  sodium_mg_per_100: number | null;
  serving_label: string;
  serving_amount: number;
};

export type OffMapped = { food: OffFood; portion: { label: string; amount: number } };

/** The product fields the function asks Open Food Facts for. */
export const OFF_FIELDS = [
  "product_name",
  "product_name_en",
  "generic_name",
  "generic_name_en",
  "brands",
  "product_quantity_unit",
  "serving_size",
  "serving_quantity",
  "serving_quantity_unit",
  "nutriments",
].join(",");

/** The app sends barcodes already normalized (packages/shared/src/barcode.ts): 8 or 13 digits. */
export function isNormalizedBarcode(value: unknown): value is string {
  return typeof value === "string" && /^(\d{8}|\d{13})$/.test(value);
}

/**
 * A store's own barcode (GS1 restricted circulation): the same code is a different product in
 * another store, so it is never fetched or shared. Copy of isStoreBarcode in
 * packages/shared/src/barcode.ts (this file cannot import); a test checks they agree.
 */
export function isStoreBarcode(code: string): boolean {
  return code.length === 8 ? /^[02]/.test(code) : /^(2|02|04)/.test(code);
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const round2 = (value: number) => Math.round(value * 100) / 100;

function num(value: unknown): number | null {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/\s+/g, " ");
  return cleaned === "" ? null : cleaned.slice(0, max);
}

/**
 * The shared food for a product, or null when the product lacks a name, calories, or macros,
 * or has numbers no real food has. A null sends the app to the label scan instead.
 */
export function foodFromOffProduct(barcode: string, product: unknown): OffMapped | null {
  if (!isObject(product) || !isObject(product.nutriments)) return null;
  const n = product.nutriments;

  const name =
    text(product.product_name_en, 120) ??
    text(product.product_name, 120) ??
    text(product.generic_name_en, 120) ??
    text(product.generic_name, 120);
  if (!name || name.length < 2) return null;

  const kj = num(n["energy-kj_100g"]);
  const kcal = num(n["energy-kcal_100g"]) ?? (kj === null ? null : kj / 4.184);
  const protein = num(n.proteins_100g);
  const carbs = num(n.carbohydrates_100g);
  const fat = num(n.fat_100g);
  if (kcal === null || protein === null || carbs === null || fat === null) return null;

  const fiber = num(n.fiber_100g);
  const sugar = num(n.sugars_100g);
  const satFat = num(n["saturated-fat_100g"]);
  const sodiumG = num(n.sodium_100g);

  const inRange = (value: number | null) => value === null || (value >= 0 && value <= 100);
  const plausible =
    kcal >= 0 &&
    kcal <= 900 &&
    [protein, carbs, fat, fiber, sugar, satFat, sodiumG].every(inRange) &&
    protein + carbs + fat <= 105;
  if (!plausible) return null;

  const unit = product.product_quantity_unit === "ml" || product.serving_quantity_unit === "ml" ? "ml" : "g";
  const servingQuantity = num(product.serving_quantity);
  const serving = servingQuantity !== null && servingQuantity > 0 && servingQuantity <= 2000 ? round2(servingQuantity) : null;
  const servingLabel = serving === null ? `100 ${unit}` : (text(product.serving_size, 60) ?? `${serving} ${unit}`);
  const servingAmount = serving ?? 100;
  const brand = text(product.brands, 200)?.split(",")[0]?.trim() || null;

  return {
    food: {
      source: "open_food_facts",
      source_ref: barcode,
      barcode,
      name,
      detail: null,
      brand,
      basis_unit: unit,
      kcal_per_100: round2(kcal),
      protein_g_per_100: round2(protein),
      carbs_g_per_100: round2(carbs),
      fat_g_per_100: round2(fat),
      fiber_g_per_100: fiber === null ? null : round2(fiber),
      sugar_g_per_100: sugar === null ? null : round2(sugar),
      sat_fat_g_per_100: satFat === null ? null : round2(satFat),
      sodium_mg_per_100: sodiumG === null ? null : round2(sodiumG * 1000),
      serving_label: servingLabel,
      serving_amount: servingAmount,
    },
    portion: { label: servingLabel, amount: servingAmount },
  };
}
