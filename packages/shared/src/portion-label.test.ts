import { describe, expect, it } from "vitest";

import { lastPortion, logAgain, nutrientsFor, portionText, type Portion } from "./index";

const hundred: Portion = { label: "100 g", amount: 100 };
const last = (label: string, amount: number, own: Portion[] = [hundred], unit: "g" | "ml" = "g") => lastPortion(label, amount, unit, own);

describe("lastPortion on a food with no portions of its own", () => {
  it.each<[string, number, string, number, number]>([
    // label, grams last logged -> one portion, its grams, how many
    ["1 medium", 118, "1 medium", 118, 1],
    ["3 large", 150, "1 large", 50, 3],
    ["2 slices", 56, "1 slice", 28, 2],
    ["2 slice", 56, "1 slice", 28, 2],
    ["1 cup", 240, "1 cup", 240, 1],
    ["3 cups", 24, "1 cup", 8, 3],
    ["1.5 cups", 360, "1 cup", 240, 1.5],
    ["0.5 bowl", 200, "1 bowl", 400, 0.5],
    ["2 glasses", 480, "1 glass", 240, 2],
    ["2 tbsp", 32, "1 tbsp", 16, 2],
    ["2 extra large", 112, "1 extra large", 56, 2],
    ["3 large eggs", 150, "1 large egg", 50, 3],
    ["2 Slices", 56, "1 slice", 28, 2],
    ["2 x 1 medium", 236, "1 medium", 118, 2],
    ["0.5 x cup, chopped", 64, "cup, chopped", 128, 0.5],
    ["2 x 3 crackers", 30, "3 crackers", 15, 2],
    ["2 x 30 g", 60, "30 g", 30, 2],
  ])("%s at %d g is %s of %d g, %d times", (label, amount, one, each, quantity) => {
    expect(last(label, amount)).toEqual({ portion: { label: one, amount: each }, quantity });
  });

  it.each([
    ["2 slices of bread", 60],
    ["2 enchiladas", 300],
    ["1 bar (60 g)", 60],
    ["60 g (1 bar)", 60],
    ["1/2 cup", 120],
    ["1 1/2 cups", 360],
    ["2-3 pieces", 90],
    ["handful", 30],
    ["2 oz", 56],
    ["8 fl oz", 245],
    ["250 ml", 258],
  ])("keeps %s whole: its count cannot be split off safely", (label, amount) => {
    expect(last(label, amount)).toEqual({ portion: { label, amount }, quantity: 1 });
  });

  it.each([["118 g"], ["62.5 g"], ["118g"], ["2"], [""], ["  "]])("has nothing to offer for %j", (label) => {
    expect(last(label, 118)).toBeNull();
  });

  it("reads millilitres as the amount only for a food counted in ml", () => {
    expect(last("355 ml", 355, [{ label: "100 ml", amount: 100 }], "ml")).toBeNull();
    expect(last("2 cups", 480, [{ label: "100 ml", amount: 100 }], "ml")).toEqual({ portion: { label: "1 cup", amount: 240 }, quantity: 2 });
  });

  it("needs a usable amount and count", () => {
    expect(last("1 medium", 0)).toBeNull();
    expect(last("1 medium", Number.NaN)).toBeNull();
    expect(last("0 x 1 medium", 118)).toBeNull();
  });
});

describe("lastPortion on a food with its own portions", () => {
  const own: Portion[] = [
    { label: "1 large", amount: 50 },
    { label: "1 Medium", amount: 44 },
    { label: "3 crackers", amount: 15 },
    hundred,
  ];

  it("uses the food's own portion instead of a second one like it", () => {
    expect(last("1 large", 50, own)).toEqual({ portion: own[0], quantity: 1 });
    expect(last("2 x 1 large", 100, own)).toEqual({ portion: own[0], quantity: 2 });
    expect(last("3 large", 150, own)).toEqual({ portion: own[0], quantity: 3 });
    expect(last("2 medium", 88, own)).toEqual({ portion: own[1], quantity: 2 });
    expect(last("1 x 100 g", 100, own)).toEqual({ portion: hundred, quantity: 1 });
    expect(last("100 g", 100, own)).toEqual({ portion: hundred, quantity: 1 });
  });

  it("does not split a label that is one of the food's own portions", () => {
    expect(last("3 crackers", 15, own)).toEqual({ portion: own[2], quantity: 1 });
  });

  it("keeps the label whole when the food's own portion weighs something else", () => {
    expect(last("3 large", 183, own)).toEqual({ portion: { label: "3 large", amount: 183 }, quantity: 1 });
  });
});

describe("portionText", () => {
  it.each<[string, number, string]>([
    ["1 medium", 1, "1 medium"],
    ["1 medium", 2, "2 medium"],
    ["1 medium", 0.5, "0.5 medium"],
    ["1 slice", 2, "2 slices"],
    ["1 cup", 1.5, "1.5 cups"],
    ["1 cup", 0.5, "0.5 cup"],
    ["1 glass", 2, "2 glasses"],
    ["1 tbsp", 3, "3 tbsp"],
    ["1 large egg", 3, "3 large eggs"],
    ["1 enchilada", 1, "1 enchilada"],
    ["1 enchilada", 2, "2 x 1 enchilada"],
    ["1 cup, chopped", 2, "2 x 1 cup, chopped"],
    ["3 crackers", 2, "2 x 3 crackers"],
    ["2 slices", 2, "2 x 2 slices"],
    ["1/2 cup", 2, "2 x 1/2 cup"],
    ["handful", 2, "2 x handful"],
    ["100 g", 1, "100 g"],
    ["100 g", 1.5, "1.5 x 100 g"],
    ["2 oz", 2, "2 x 2 oz"],
  ])("%s, %d times, reads %s", (label, quantity, text) => {
    expect(portionText(label, quantity)).toBe(text);
  });
});

describe("a portion logged, reopened, and logged again", () => {
  it.each(["1 medium", "1 slice", "1 large egg", "1 enchilada", "handful", "1/2 cup", "2 oz", "1 bar (60 g)"])(
    "%s keeps its grams for every count",
    (label) => {
      for (const quantity of [0.5, 1, 2, 3, 7]) {
        const again = last(portionText(label, quantity), 118 * quantity)!;
        expect(again.portion.amount * again.quantity).toBeCloseTo(118 * quantity, 6);
        expect(portionText(again.portion.label, again.quantity)).toBe(portionText(label, quantity));
      }
    },
  );

  it("counts calories from the grams, whatever the label says", () => {
    const banana = { kcal_per_100: 89, protein_g_per_100: 1.1, carbs_g_per_100: 22.8, fat_g_per_100: 0.3 };
    const { portion } = last("1 medium", 118)!;
    expect(nutrientsFor(banana, portion.amount * 2).kcal).toBe(210);
  });
});

describe("logAgain", () => {
  const bar = { basis_unit: "g" as const, serving_label: "1 bar", serving_amount: 45 };
  const again = (portionLabel: string | null, amount: number, food: Parameters<typeof logAgain>[1] = bar) => logAgain({ portionLabel, amount }, food);

  it("counts a serving at what it weighs now", () => {
    expect(again("1 bar", 40)).toEqual({ portionLabel: "1 bar", amount: 45 });
    expect(again("3 bars", 120)).toEqual({ portionLabel: "3 bars", amount: 135 });
    expect(again("0.5 bar", 20)).toEqual({ portionLabel: "0.5 bar", amount: 22.5 });
    expect(again("2 x 1 cup, chopped", 100, { ...bar, serving_label: "1 cup, chopped", serving_amount: 60 })).toEqual({ portionLabel: "2 x 1 cup, chopped", amount: 120 });
  });

  it("leaves a weight and any other portion as logged", () => {
    for (const label of ["40 g", "1 slice", null]) expect(again(label, 40)).toEqual({ portionLabel: label, amount: 40 });
    expect(again("1 bar", 40, { ...bar, serving_label: null, serving_amount: null })).toEqual({ portionLabel: "1 bar", amount: 40 });
  });

  it("drops a weight in the unit the food had before", () => {
    expect(again("40 g", 40, { ...bar, basis_unit: "ml" })).toBeNull();
    expect(again("40.5 ml", 40.5, { ...bar, basis_unit: "ml" })).not.toBeNull();
  });
});
