import { describe, expect, it } from "vitest";
import { dayMicronutrients, dvPercent, MICRONUTRIENTS, type FoodMicronutrients } from "./micronutrients";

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
