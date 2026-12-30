/** One food record as it appears in USDA FoodData Central's JSON downloads. */
export type UsdaFood = {
  dataType?: string;
  fdcId?: number;
  description?: string;
  foodNutrients?: { nutrient?: { id?: number; unitName?: string }; amount?: number | null }[];
  foodPortions?: {
    sequenceNumber?: number;
    amount?: number;
    value?: number;
    modifier?: string;
    gramWeight?: number;
    portionDescription?: string;
    measureUnit?: { name?: string };
  }[];
};

export type FoodRow = {
  source: "usda_foundation" | "usda_sr_legacy" | "usda_survey";
  source_ref: string;
  name: string;
  detail: string | null;
  kcal_per_100: number;
  protein_g_per_100: number;
  carbs_g_per_100: number;
  fat_g_per_100: number;
  fiber_g_per_100: number | null;
  sugar_g_per_100: number | null;
  sat_fat_g_per_100: number | null;
  sodium_mg_per_100: number | null;
};

export type PortionRow = { label: string; amount: number; position: number };

const SOURCES: Record<string, FoodRow["source"]> = {
  Foundation: "usda_foundation",
  "SR Legacy": "usda_sr_legacy",
  "Survey (FNDDS)": "usda_survey",
};

// USDA nutrient ids. Energy has three forms; plain kcal is preferred.
const ENERGY = [1008, 2047, 2048];
const PROTEIN = 1003;
const FAT = 1004;
const CARBS = 1005;
const FIBER = 1079;
const SUGARS = [2000, 1063];
const SATURATED_FAT = 1258;
const SODIUM = 1093;

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Turns one USDA record into a row for `foods` and rows for `food_portions`, or null if it can't be used. */
export function mapUsdaFood(record: UsdaFood): { food: FoodRow; portions: PortionRow[] } | null {
  const source = SOURCES[record.dataType ?? ""];
  if (!source || record.fdcId === undefined) return null;

  const description = (record.description ?? "").trim();
  const comma = description.indexOf(",");
  const name = (comma === -1 ? description : description.slice(0, comma)).trim();
  const detail = comma === -1 ? null : description.slice(comma + 1).trim() || null;
  if (name.length < 2) return null;

  const amounts = new Map<number, number>();
  for (const entry of record.foodNutrients ?? []) {
    const id = entry.nutrient?.id;
    if (id !== undefined && typeof entry.amount === "number") amounts.set(id, entry.amount);
  }
  const first = (ids: number[]) => ids.map((id) => amounts.get(id)).find((value) => value !== undefined);
  const required = (id: number) => round2(Math.max(0, amounts.get(id) ?? 0));
  const optional = (value: number | undefined) => (value === undefined ? null : round2(Math.max(0, value)));

  const kcal = first(ENERGY);
  if (kcal === undefined) return null;

  return {
    food: {
      source,
      source_ref: String(record.fdcId),
      name,
      detail,
      kcal_per_100: round2(Math.max(0, kcal)),
      protein_g_per_100: required(PROTEIN),
      carbs_g_per_100: required(CARBS),
      fat_g_per_100: required(FAT),
      fiber_g_per_100: optional(amounts.get(FIBER)),
      sugar_g_per_100: optional(first(SUGARS)),
      sat_fat_g_per_100: optional(amounts.get(SATURATED_FAT)),
      sodium_mg_per_100: optional(amounts.get(SODIUM)),
    },
    portions: mapPortions(record),
  };
}

function mapPortions(record: UsdaFood): PortionRow[] {
  const seen = new Set<string>();
  const portions: PortionRow[] = [];
  const ordered = [...(record.foodPortions ?? [])].sort(
    (a, b) => (a.sequenceNumber ?? 0) - (b.sequenceNumber ?? 0),
  );

  for (const portion of ordered) {
    if (!portion.gramWeight || portion.gramWeight <= 0) continue;
    const label = portionLabel(portion);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    portions.push({ label, amount: round2(portion.gramWeight), position: portions.length });
  }
  return portions;
}

function portionLabel(portion: NonNullable<UsdaFood["foodPortions"]>[number]): string | null {
  // Survey foods carry a ready-made description; their "modifier" is only a numeric code.
  const described = portion.portionDescription?.trim();
  if (described !== undefined) {
    return described === "" || described === "Quantity not specified" ? null : described;
  }

  const unit = portion.measureUnit?.name?.trim() ?? "";
  if (unit === "RACC") return null; // a regulatory reference amount, not a household measure
  const modifier = portion.modifier?.trim() ?? "";
  const count = String(round2(portion.amount ?? portion.value ?? 1));

  if (unit === "" || unit === "undetermined") return modifier ? `${count} ${modifier}` : null;
  return modifier ? `${count} ${unit} ${modifier}` : `${count} ${unit}`;
}
