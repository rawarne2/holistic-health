import { describe, expect, it } from "vitest";
import { bestRule, outcomesFrom, RULE_GRID, scoreMatchSet, type MealOutcome, type TestMeal } from "./match-score";

const meals: TestMeal[] = [
  {
    id: 1,
    text: "eggs and toast",
    items: [
      { label: "eggs", accept: [{ id: "egg", name: "Egg" }] },
      { label: "toast", accept: [{ id: "toast", name: "Toast" }] },
      { label: "house sauce", accept: [] },
    ],
  },
];

const outcome = (candidates: [string, number, number, string][][]): MealOutcome[] => [
  { mealId: 1, items: candidates.map((c, i) => ({ name: `item ${i}`, candidates: c })) },
];

const rule = { minScore: 0.6, minLead: 0.05 };

describe("scoreMatchSet", () => {
  it("counts expected items whose food was preselected, and wrong preselections", () => {
    const score = scoreMatchSet(
      meals,
      outcome([
        [["egg", 0.9, 149, "Egg"]],
        [["bagel", 0.9, 250, "Bagel"]],
        [["sauce", 0.3, 100, "Sauce"]],
      ]),
      rule,
    );
    expect(score).toEqual({ expected: 2, right: 1, aiItems: 3, wrong: 1, rightRate: 0.5, wrongRate: 1 / 3 });
  });

  it("uses each AI item for one expected item only", () => {
    const twoEggs: TestMeal[] = [{ id: 1, text: "", items: [
      { label: "egg a", accept: [{ id: "egg", name: "Egg" }] },
      { label: "egg b", accept: [{ id: "egg", name: "Egg" }] },
    ] }];
    expect(scoreMatchSet(twoEggs, outcome([[["egg", 0.9, 149, "Egg"]]]), rule).right).toBe(1);
  });

  it("counts a missing meal as nothing right", () => {
    expect(scoreMatchSet(meals, [], rule)).toMatchObject({ expected: 2, right: 0, aiItems: 0, wrongRate: 0 });
  });
});

describe("bestRule", () => {
  it("picks the highest right rate whose wrong rate is at most 5%", () => {
    const results = [
      { rule: { minScore: 0.5, minLead: 0 }, score: { expected: 10, right: 9, aiItems: 10, wrong: 1, rightRate: 0.9, wrongRate: 0.1 } },
      { rule: { minScore: 0.7, minLead: 0 }, score: { expected: 10, right: 8, aiItems: 10, wrong: 0, rightRate: 0.8, wrongRate: 0 } },
      { rule: { minScore: 0.8, minLead: 0 }, score: { expected: 10, right: 8, aiItems: 10, wrong: 0, rightRate: 0.8, wrongRate: 0 } },
    ];
    // ties go to the stricter rule
    expect(bestRule(results)?.rule).toEqual({ minScore: 0.8, minLead: 0 });
  });

  it("is null when no rule keeps wrong matches at 5% or less", () => {
    expect(bestRule([{ rule, score: { expected: 1, right: 1, aiItems: 10, wrong: 1, rightRate: 1, wrongRate: 0.1 } }])).toBeNull();
  });
});

describe("outcomesFrom", () => {
  it("joins drafts and match rows by meal and item", () => {
    const drafts = [{ id: 1, draft: { kind: "meal" as const, meal: { meal_type: "breakfast" as const, items: [{ name: "Egg" }, { name: "Toast" }] } } }];
    const rows = [{ m: 1, i: 1, c: [["toast", 0.8, 300, "Toast"]] as [string, number, number, string][] }];
    expect(outcomesFrom(drafts, rows)).toEqual([
      { mealId: 1, items: [{ name: "Egg", candidates: [] }, { name: "Toast", candidates: [["toast", 0.8, 300, "Toast"]] }] },
    ]);
  });
});

describe("RULE_GRID", () => {
  it("covers scores 0.30 to 0.90 and four leads", () => {
    expect(RULE_GRID).toHaveLength(13 * 4);
    expect(RULE_GRID[0]).toEqual({ minScore: 0.3, minLead: 0 });
  });
});
