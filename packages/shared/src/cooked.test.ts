import { describe, expect, it } from "vitest";

import {
  COOKED_KIND_INFO,
  cookedEntryLabel,
  cookedFromDry,
  cupLabel,
  cupPortion,
  dryFromCooked,
  guessCookedKind,
  modeNames,
  parseCookedCups,
  prefillCookedKind,
  resolveCookedKind,
} from "./index";

describe("guessCookedKind", () => {
  it("names dry staples by their name, when they have dry-food calories", () => {
    expect(guessCookedKind("Penne Rigate", 350)).toBe("pasta");
    expect(guessCookedKind("Rice noodles", 360)).toBe("pasta");
    expect(guessCookedKind("Rice, white, long-grain, regular, raw, enriched", 365)).toBe("white_rice");
    expect(guessCookedKind("Organic Brown Rice", 360)).toBe("brown_rice");
    expect(guessCookedKind("Jasmine", 360)).toBe("white_rice");
    expect(guessCookedKind("Tri-color quinoa", 368)).toBe("grains");
    expect(guessCookedKind("Old fashioned oats", 379)).toBe("oats");
    expect(guessCookedKind("Red lentils", 358)).toBe("beans_lentils");
    expect(guessCookedKind("Black beans, dry", 341)).toBe("beans_lentils");
  });

  it("gives cooked or precooked foods no kind", () => {
    expect(guessCookedKind("Rice, white, long-grain, cooked", 130)).toBeNull();
    expect(guessCookedKind("Ready rice pouch", 150)).toBeNull();
    expect(guessCookedKind("Black beans, canned", 91)).toBeNull();
  });

  it("gives popcorn its kind whatever its calories", () => {
    expect(guessCookedKind("Butter popcorn", 500)).toBe("popcorn");
    expect(guessCookedKind("Popping corn kernels", 375)).toBe("popcorn");
  });

  it("ignores products that are not cooked from dry", () => {
    expect(guessCookedKind("Rice cakes", 387)).toBeNull();
    expect(guessCookedKind("Oat milk", 400)).toBeNull();
    expect(guessCookedKind("Chewy granola bars with oats", 420)).toBeNull();
    expect(guessCookedKind("Rice flour", 366)).toBeNull();
    expect(guessCookedKind("Greek yogurt", 97)).toBeNull();
  });
});

describe("resolveCookedKind and prefillCookedKind", () => {
  it("uses a stored kind, treats none as no kind, and guesses when nothing is stored", () => {
    expect(resolveCookedKind("pasta", "Mystery", 10)).toBe("pasta");
    expect(resolveCookedKind("none", "Spaghetti", 350)).toBeNull();
    expect(resolveCookedKind(null, "Spaghetti", 350)).toBe("pasta");
    expect(resolveCookedKind(undefined, "Apple", 52)).toBeNull();
  });

  it("prefills from the name, and never for drained food", () => {
    expect(prefillCookedKind("dry", "Spaghetti", 350)).toBe("pasta");
    expect(prefillCookedKind(null, "Spaghetti", 350)).toBe("pasta");
    expect(prefillCookedKind("drained", "Chickpeas", 300)).toBe("none");
    expect(prefillCookedKind("dry", "Mystery mix", 350)).toBe("none");
  });
});

describe("conversions", () => {
  it("divides by the ratio for dry and multiplies for cooked, to one decimal", () => {
    expect(dryFromCooked("pasta", 140)).toBe(62.2);
    expect(cookedFromDry("pasta", 56)).toBe(126);
    expect(dryFromCooked("popcorn", 32)).toBe(32);
    expect(dryFromCooked("white_rice", 158)).toBe(52.7);
  });

  it("has one cup portion per kind", () => {
    expect(cupPortion("pasta")).toEqual({ label: "1 cup cooked", amount: COOKED_KIND_INFO.pasta.cupGrams });
    expect(cupPortion("popcorn")).toEqual({ label: "1 cup popped", amount: 8 });
  });

  it("names the switch's sides", () => {
    expect(modeNames("pasta")).toEqual({ cooked: "Cooked", asSold: "Dry" });
    expect(modeNames("popcorn")).toEqual({ cooked: "Popped", asSold: "Unpopped" });
  });
});

describe("labels", () => {
  it("writes cups", () => {
    expect(cupLabel("pasta", 1)).toBe("1 cup cooked");
    expect(cupLabel("pasta", 0.5)).toBe("0.5 cup cooked");
    expect(cupLabel("popcorn", 4)).toBe("4 cups popped");
  });

  it("shows the dry weight the label is counted at", () => {
    expect(cookedEntryLabel("pasta", { cups: 1 }, 62.2, "g")).toBe("1 cup cooked (62 g dry)");
    expect(cookedEntryLabel("pasta", { cookedAmount: 150 }, 66.7, "g")).toBe("150 g cooked (67 g dry)");
    expect(cookedEntryLabel("popcorn", { cups: 4 }, 32, "g")).toBe("4 cups popped (32 g)");
    expect(cookedEntryLabel("popcorn", { cookedAmount: 32 }, 32, "g")).toBe("32 g popped");
  });

  it("reads the cups back from a label", () => {
    expect(parseCookedCups("1 cup cooked (62 g dry)")).toBe(1);
    expect(parseCookedCups("2.5 cups popped (20 g)")).toBe(2.5);
    expect(parseCookedCups("150 g cooked (67 g dry)")).toBeNull();
    expect(parseCookedCups("2 x 1 large")).toBeNull();
  });
});
