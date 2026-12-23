import { describe, expect, it } from "vitest";

import {
  ActivitySchema,
  FAT_SHARE,
  GoalSchema,
  KCAL_PER_WEEKLY_LB,
  MAX_CUT_SHARE,
  SexSchema,
  WEEKLY_LB,
  ageOn,
  bmi,
  calculateTargets,
  cmFromFeetInches,
  feetInchesFromCm,
  kcalFloor,
  kgFromLb,
  lbFromKg,
  macroKcal,
  parseWholeNumber,
  progress,
  proteinPerKg,
  targetBlock,
  targetForDay,
  type TargetAnswers,
} from "./targets";

const day = "2026-12-23";

/** 36 on `day`: resting burn 1750, maintenance 2712.5. */
const man: TargetAnswers = {
  sex: "male",
  birthDate: "1990-06-15",
  heightCm: 180,
  weightKg: 80,
  activity: "moderate",
  goal: "maintain",
  weeklyLb: 0,
};

/** 40 on `day`: resting burn 1320.25, maintenance 1584.3. */
const woman: TargetAnswers = {
  sex: "female",
  birthDate: "1986-01-10",
  heightCm: 165,
  weightKg: 65,
  activity: "sedentary",
  goal: "lose",
  weeklyLb: 1.5,
};

describe("choices", () => {
  it("lists the answers and paces on offer", () => {
    expect(SexSchema.options).toEqual(["female", "male", "unspecified"]);
    expect(ActivitySchema.options).toEqual(["sedentary", "light", "moderate", "very", "extra"]);
    expect(GoalSchema.options).toEqual(["lose", "maintain", "gain"]);
    expect(WEEKLY_LB).toEqual({ lose: [0.5, 1, 1.5], maintain: [0], gain: [0.25, 0.5] });
  });
});

describe("rates", () => {
  it("are the ones the targets are worked out with", () => {
    expect(KCAL_PER_WEEKLY_LB).toBe(500);
    expect(MAX_CUT_SHARE).toBe(0.25);
    expect(FAT_SHARE).toBe(0.3);
    expect([proteinPerKg("lose"), proteinPerKg("maintain"), proteinPerKg("gain")]).toEqual([2, 1.6, 1.6]);
  });
});

describe("targetBlock on a half-filled form", () => {
  const nothing = {
    sex: null,
    birthDate: null,
    heightCm: null,
    weightKg: null,
    activity: null,
    goal: null,
    weeklyLb: null,
  };

  it("checks each answer once it is there", () => {
    expect(targetBlock(nothing, day)).toBeNull();
    expect(targetBlock({ ...nothing, birthDate: "2008-12-24" }, day)).toBe("under_18");
    expect(targetBlock({ ...nothing, heightCm: 119 }, day)).toBe("height");
    expect(targetBlock({ ...nothing, weightKg: 34 }, day)).toBe("weight");
    expect(targetBlock({ ...nothing, goal: "lose", heightCm: 180, weightKg: 55 }, day)).toBe("underweight");
    expect(targetBlock({ ...nothing, goal: "lose", weightKg: 55 }, day)).toBeNull();
  });
});

describe("calculateTargets", () => {
  it("keeps you at maintenance", () => {
    expect(calculateTargets(man, day)).toEqual({
      restingKcal: 1750,
      maintenanceKcal: 2713,
      kcal: 2710,
      protein_g: 130,
      fat_g: 90,
      carbs_g: 345,
      limits: [],
    });
  });

  it("takes 500 kcal a day off to lose 1 lb a week", () => {
    expect(calculateTargets({ ...man, goal: "lose", weeklyLb: 1 }, day)).toMatchObject({
      kcal: 2210,
      protein_g: 160,
      fat_g: 75,
      carbs_g: 225,
      limits: [],
    });
  });

  it("adds 125 kcal a day to gain 0.25 lb a week", () => {
    // 2712.5 + 125 = 2837.5
    expect(calculateTargets({ ...man, goal: "gain", weeklyLb: 0.25 }, day).kcal).toBe(2840);
  });

  it("caps the cut at 25% of maintenance, then applies the floor", () => {
    expect(calculateTargets(woman, day)).toMatchObject({
      restingKcal: 1320,
      maintenanceKcal: 1584,
      kcal: 1200,
      limits: ["max_cut", "floor"],
    });
  });

  it("lists the 25% cap alone when it stays above the floor", () => {
    // 1420.25 resting, 1704.3 maintenance, cut capped at 426.075
    expect(calculateTargets({ ...woman, weightKg: 75 }, day)).toMatchObject({ kcal: 1280, limits: ["max_cut"] });
  });

  it("lists the floor alone when the cut was within 25%", () => {
    expect(calculateTargets({ ...woman, sex: "unspecified", weeklyLb: 0.5 }, day)).toMatchObject({
      restingKcal: 1403,
      maintenanceKcal: 1684,
      kcal: 1500,
      limits: ["floor"],
    });
  });

  it("applies the floor when not losing", () => {
    // 500 + 937.5 - 400 - 161 = 876.5 resting, 1051.8 maintenance
    const small = { ...woman, birthDate: "1946-01-10", heightCm: 150, weightKg: 50, goal: "maintain", weeklyLb: 0 } as const;
    expect(calculateTargets(small, day)).toMatchObject({ kcal: 1200, limits: ["floor"] });
  });

  it("keeps protein at 35% of calories or less", () => {
    expect(calculateTargets(woman, day).protein_g).toBe(105);
  });

  it("rounds protein down when the nearest 5 g would pass 35%", () => {
    // At 1690 kcal, 35% is 147.9 g: the nearest 5 g would be 150.
    const answers: TargetAnswers = {
      ...man,
      birthDate: "1966-12-23",
      heightCm: 170,
      weightKg: 85,
      activity: "sedentary",
      goal: "lose",
      weeklyLb: 0.5,
    };
    // 850 + 1062.5 - 300 + 5 = 1617.5 resting, 1941 maintenance, 1691 after the cut
    expect(calculateTargets(answers, day)).toMatchObject({ kcal: 1690, protein_g: 145 });
  });

  it("does not lose 5 g of protein to floating point", () => {
    // 2583.75 resting, 3552.7 maintenance, minus 750 = 2802.7; 35% of 2800 is exactly 245 g
    const answers: TargetAnswers = {
      ...man,
      birthDate: "2008-12-23",
      heightCm: 203,
      weightKg: 140,
      activity: "light",
      goal: "lose",
      weeklyLb: 1.5,
    };
    expect(calculateTargets(answers, day)).toMatchObject({ kcal: 2800, protein_g: 245 });
  });

  it("counts protein on no more than the weight at BMI 30", () => {
    expect(calculateTargets({ ...man, heightCm: 170, weightKg: 150 }, day).protein_g).toBe(140);
  });
});

describe("kcalFloor", () => {
  it("is 1,200 for female and 1,500 otherwise", () => {
    expect(kcalFloor("female")).toBe(1200);
    expect(kcalFloor("male")).toBe(1500);
    expect(kcalFloor("unspecified")).toBe(1500);
  });
});

describe("bmi and macroKcal", () => {
  it("works out BMI", () => {
    expect(bmi(180, 80)).toBeCloseTo(24.69, 2);
  });

  it("counts 4, 4 and 9 kcal per gram", () => {
    expect(macroKcal({ protein_g: 100, carbs_g: 200, fat_g: 50 })).toBe(1650);
  });
});

describe("ageOn", () => {
  it("counts whole years", () => {
    expect(ageOn("2008-12-23", day)).toBe(18);
    expect(ageOn("2008-12-24", day)).toBe(17);
  });

  it("moves a 29 February birthday to 1 March in other years", () => {
    expect(ageOn("2008-02-29", "2026-02-28")).toBe(17);
    expect(ageOn("2008-02-29", "2026-03-01")).toBe(18);
  });
});

describe("targetBlock", () => {
  it("lets a valid adult through", () => {
    expect(targetBlock(man, day)).toBeNull();
  });

  it("blocks under 18 before anything else", () => {
    expect(targetBlock({ ...man, birthDate: "2008-12-24" }, day)).toBe("under_18");
    expect(targetBlock({ ...man, birthDate: "2015-01-01", heightCm: 90 }, day)).toBe("under_18");
  });

  it("takes heights from 120 to 230 cm", () => {
    expect(targetBlock({ ...man, heightCm: 119.9 }, day)).toBe("height");
    expect(targetBlock({ ...man, heightCm: 230.1 }, day)).toBe("height");
    expect(targetBlock({ ...man, heightCm: 120 }, day)).toBeNull();
    expect(targetBlock({ ...man, heightCm: 230 }, day)).toBeNull();
  });

  it("takes weights from 35 to 300 kg", () => {
    expect(targetBlock({ ...man, weightKg: 34.9 }, day)).toBe("weight");
    expect(targetBlock({ ...man, weightKg: 300.1 }, day)).toBe("weight");
    expect(targetBlock({ ...man, weightKg: 35 }, day)).toBeNull();
    expect(targetBlock({ ...man, weightKg: 300 }, day)).toBeNull();
  });

  it("blocks input it cannot read", () => {
    expect(targetBlock({ ...man, birthDate: "" }, day)).toBe("under_18");
    expect(targetBlock({ ...man, birthDate: "abc" }, day)).toBe("under_18");
    expect(targetBlock({ ...man, heightCm: NaN }, day)).toBe("height");
    expect(targetBlock({ ...man, weightKg: NaN }, day)).toBe("weight");
  });

  it("does not offer losing below a BMI of 18.5", () => {
    const thin = { ...man, weightKg: 59 };
    expect(targetBlock({ ...thin, goal: "lose", weeklyLb: 1 }, day)).toBe("underweight");
    expect(targetBlock(thin, day)).toBeNull();
    expect(targetBlock({ ...thin, goal: "gain", weeklyLb: 0.5 }, day)).toBeNull();
  });
});

describe("parseWholeNumber", () => {
  it("reads what a number field holds", () => {
    expect(parseWholeNumber("2,350")).toBe(2350);
    expect(parseWholeNumber(" 160 ")).toBe(160);
    expect(parseWholeNumber("2350.6")).toBe(2351);
    expect(parseWholeNumber("0")).toBe(0);
  });

  it("rejects anything else", () => {
    for (const text of ["", "abc", "-5", "1e3", "12 34", "160,5"]) {
      expect(parseWholeNumber(text), text).toBeNull();
    }
  });
});

describe("targetForDay", () => {
  const rows = [{ effective_from: "2026-12-10" }, { effective_from: "2026-12-01" }, { effective_from: "2026-12-20" }];

  it("picks the newest row on or before the day", () => {
    expect(targetForDay(rows, "2026-12-15")).toBe(rows[0]);
    expect(targetForDay(rows, "2026-12-20")).toBe(rows[2]);
    expect(targetForDay(rows, "2027-01-05")).toBe(rows[2]);
  });

  it("is null before the first row", () => {
    expect(targetForDay(rows, "2026-11-30")).toBeNull();
    expect(targetForDay([], day)).toBeNull();
  });
});

describe("progress", () => {
  it("gives the filled part of the bar and what is left", () => {
    expect(progress(50, 200)).toEqual({ fraction: 0.25, left: 150 });
    expect(progress(250, 200)).toEqual({ fraction: 1, left: -50 });
  });

  it("handles a target of 0", () => {
    expect(progress(120, 0)).toEqual({ fraction: 1, left: -120 });
    expect(progress(0, 0)).toEqual({ fraction: 0, left: 0 });
  });
});

describe("units", () => {
  it("gets every whole pound back", () => {
    for (let lb = 80; lb <= 660; lb++) expect(Math.round(lbFromKg(kgFromLb(lb)))).toBe(lb);
  });

  it("gets every whole inch back as the same feet and inches", () => {
    for (let total = 48; total <= 90; total++) {
      const feet = Math.floor(total / 12);
      const inches = total % 12;
      expect(feetInchesFromCm(cmFromFeetInches(feet, inches))).toEqual({ feet, inches });
    }
  });

  it("never shows 12 inches", () => {
    expect(feetInchesFromCm(182.5)).toEqual({ feet: 6, inches: 0 });
  });
});
