import { describe, expect, it } from "vitest";
import {
  dayMicronutrients,
  dvPercent,
  isPossiblePer100,
  MICRONUTRIENTS,
  micronutrientsPer100,
  STORED_MICRONUTRIENTS,
  type FoodMicronutrients,
} from "./micronutrients";

const food = (id: string, per_100: Record<string, number> | null, more: Partial<FoodMicronutrients> = {}): FoodMicronutrients => ({
  id,
  basis_unit: "g",
  fiber_g_per_100: null,
  sat_fat_g_per_100: null,
  sodium_mg_per_100: null,
  per_100,
  ...more,
});
const eaten = (food_id: string | null, amount: number, basis_unit: "g" | "ml" = "g") => ({ food_id, amount, basis_unit });
const total = (key: string, ...args: Parameters<typeof dayMicronutrients>) =>
  dayMicronutrients(...args).find((row) => row.nutrient.key === key)!;

describe("MICRONUTRIENTS", () => {
  it("names each one once, with its unit at the end of its key and a daily value", () => {
    expect(new Set(MICRONUTRIENTS.map(({ key }) => key)).size).toBe(MICRONUTRIENTS.length);
    expect(new Set(MICRONUTRIENTS.map(({ usdaId }) => usdaId)).size).toBe(MICRONUTRIENTS.length);
    for (const { key, unit, dailyValue } of MICRONUTRIENTS) {
      expect(key.endsWith(`_${unit}`)).toBe(true);
      expect(dailyValue).toBeGreaterThan(0);
    }
  });
});

describe("dayMicronutrients", () => {
  it("adds up each food's amount per 100", () => {
    const foods = [food("milk", { calcium_mg: 113, vitamin_d_mcg: 1.3 }), food("kale", { calcium_mg: 254, vitamin_d_mcg: 0 })];
    const row = total("calcium_mg", [eaten("milk", 244), eaten("kale", 50)], foods);
    expect(row.amount).toBeCloseTo(402.72);
    expect(row).toMatchObject({ listed: 2, of: 2 });
  });

  it("counts a food logged twice as two", () => {
    const row = total("iron_mg", [eaten("egg", 50), eaten("egg", 100)], [food("egg", { iron_mg: 2 })]);
    expect(row).toMatchObject({ amount: 3, listed: 2, of: 2 });
  });

  it("says how many foods list it, and never counts an unknown as zero", () => {
    const items = [eaten("egg", 100), eaten("bar", 40), eaten(null, 200), eaten("gone", 10)];
    const foods = [food("egg", { iron_mg: 2 }), food("bar", null)];
    expect(total("iron_mg", items, foods)).toMatchObject({ amount: 2, listed: 1, of: 4 });
    expect(total("iodine_mcg", items, foods)).toMatchObject({ amount: null, listed: 0, of: 4 });
  });

  it("keeps a listed zero as a known zero", () => {
    expect(total("vitamin_c_mg", [eaten("egg", 100)], [food("egg", { vitamin_c_mg: 0 })])).toMatchObject({ amount: 0, listed: 1 });
  });

  it("takes fiber, saturated fat and sodium from the food's own columns, so labels count too", () => {
    const bar = food("bar", null, { fiber_g_per_100: 10, sat_fat_g_per_100: 5, sodium_mg_per_100: 200 });
    const items = [eaten("bar", 40)];
    expect(total("fiber_g", items, [bar]).amount).toBeCloseTo(4);
    expect(total("saturated_fat_g", items, [bar]).amount).toBeCloseTo(2);
    expect(total("sodium_mg", items, [bar]).amount).toBeCloseTo(80);
  });

  it("does not use numbers per 100 g for an amount in ml", () => {
    expect(total("calcium_mg", [eaten("milk", 240, "ml")], [food("milk", { calcium_mg: 113 })])).toMatchObject({ amount: null, listed: 0, of: 1 });
  });
});

describe("dvPercent", () => {
  it("is the share of the daily value, rounded", () => {
    const calcium = MICRONUTRIENTS.find(({ key }) => key === "calcium_mg")!;
    expect(dvPercent(calcium, 325)).toBe(25);
    expect(dvPercent(calcium, 2600)).toBe(200);
    expect(dvPercent(calcium, 0)).toBe(0);
  });
});

describe("STORED_MICRONUTRIENTS", () => {
  it("has every one that foods has no column for", () => {
    const keys = STORED_MICRONUTRIENTS.map(({ key }) => key);
    expect(keys).toHaveLength(MICRONUTRIENTS.length - 3);
    expect(keys).toContain("cholesterol_mg");
    for (const key of ["sodium_mg", "fiber_g", "saturated_fat_g"]) expect(keys).not.toContain(key);
  });

  it("has keys the database accepts", () => {
    // food_nutrients_valid in the food_nutrients_own_foods migration.
    for (const { key } of STORED_MICRONUTRIENTS) expect(key).toMatch(/^[a-z][a-z0-9_]{0,40}_(mg|mcg)$/);
  });
});

describe("micronutrientsPer100", () => {
  it("converts what a label states per serving", () => {
    expect(micronutrientsPer100({ calcium_mg: 260, iron_mg: 8, vitamin_d_mcg: 2 }, 55)).toEqual({
      calcium_mg: 472.727,
      iron_mg: 14.545,
      vitamin_d_mcg: 3.636,
    });
  });

  it("keeps a printed 0, and leaves out what is not known", () => {
    expect(micronutrientsPer100({ vitamin_d_mcg: 0 }, 28)).toEqual({ vitamin_d_mcg: 0 });
    expect(micronutrientsPer100({}, 28)).toEqual({});
  });
});

describe("isPossiblePer100", () => {
  it("refuses a nutrient that weighs more than its food, in that nutrient's own unit", () => {
    expect(isPossiblePer100("calcium_mg", 100_000)).toBe(true);
    expect(isPossiblePer100("calcium_mg", 100_001)).toBe(false);
    expect(isPossiblePer100("vitamin_b12_mcg", 333_333)).toBe(true);
    expect(isPossiblePer100("vitamin_b12_mcg", 100_000_001)).toBe(false);
  });

  it("refuses what is not an amount", () => {
    for (const value of [-0.1, Number.NaN, Number.POSITIVE_INFINITY]) expect(isPossiblePer100("iron_mg", value)).toBe(false);
    expect(isPossiblePer100("iron_mg", 0)).toBe(true);
  });
});
