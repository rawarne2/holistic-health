import { describe, expect, it } from "vitest";
import type { NutrientRow } from "./map-nutrients";
import { planBackfill } from "./plan-backfill";

const row = (source_ref: string, per_100: NutrientRow["per_100"], source: NutrientRow["source"] = "usda_survey"): NutrientRow => ({ source, source_ref, per_100 });
const food = (id: string, source_ref: string, source = "usda_survey") => ({ id, source, source_ref });

describe("planBackfill", () => {
  it("matches by source and source_ref together", () => {
    const rows = [row("1", { iron_mg: 1 }), row("1", { iron_mg: 2 }, "usda_foundation")];
    expect(planBackfill(rows, [food("a", "1", "usda_foundation")], new Map())).toEqual({
      writes: [{ food_id: "a", per_100: { iron_mg: 2 } }],
      unchanged: 0,
      notInDatabase: 1,
      notInFiles: 0,
    });
  });

  it("writes only what is new or different, whatever the order of the keys", () => {
    const rows = [row("1", { iron_mg: 1, zinc_mg: 2 }), row("2", { iron_mg: 3 }), row("3", { iron_mg: 4, zinc_mg: 1 })];
    const foods = [food("a", "1"), food("b", "2"), food("c", "3")];
    const existing = new Map([["a", { zinc_mg: 2, iron_mg: 1 }], ["b", { iron_mg: 9 }], ["c", { iron_mg: 4 }]]);
    const plan = planBackfill(rows, foods, existing);
    expect(plan.writes.map(({ food_id }) => food_id)).toEqual(["b", "c"]);
    expect(plan.unchanged).toBe(1);
  });

  it("writes nothing for a food whose record lists nothing, and counts foods the files do not have", () => {
    const plan = planBackfill([row("1", {})], [food("a", "1"), food("b", "2")], new Map());
    expect(plan).toEqual({ writes: [], unchanged: 0, notInDatabase: 0, notInFiles: 1 });
  });
});
