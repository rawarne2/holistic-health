import { describe, expect, it } from "vitest";
import {
  bestRule,
  capturedMeals,
  commonMeals,
  failures,
  matchSql,
  outcomesFrom,
  rerankCandidates,
  RULE_GRID,
  scoreMatchSet,
  type MealOutcome,
  type TestMeal,
} from "./match-score";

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

  it("uses an item's pick instead of the rule when it has one", () => {
    const picked: MealOutcome[] = [
      {
        mealId: 1,
        items: [
          // the rule would preselect the bagel; the pick chooses the egg
          { name: "eggs", candidates: [["bagel", 0.95, 250, "Bagel"], ["egg", 0.4, 149, "Egg"]], pick: "egg" },
          // a confident candidate, but the pick says estimate it
          { name: "toast", candidates: [["toast", 0.95, 300, "Toast"]], pick: null },
          { name: "sauce", candidates: [["bagel", 0.95, 250, "Bagel"]], pick: "bagel" },
        ],
      },
    ];
    expect(scoreMatchSet(meals, picked, rule)).toEqual({ expected: 2, right: 1, aiItems: 3, wrong: 1, rightRate: 0.5, wrongRate: 1 / 3 });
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

describe("outcomesFrom with picks", () => {
  const drafts = [
    { id: 1, draft: { kind: "meal", meal: { items: [{ name: "Egg" }, { name: "Toast" }] } } },
    { id: 2, error: "AI provider busy (HTTP 429)" },
    { id: 3, draft: { kind: "meal", meal: { items: [{ name: "Milk" }] } } },
    { id: 4, draft: { kind: "meal", meal: { items: [{ name: "Tea" }] } } },
  ];
  const rows = [{ m: 1, i: 0, c: [["egg", 0.8, 149, "Egg"]] as [string, number, number, string][] }];
  const picks = [
    { id: 1, picks: ["egg"] },
    { id: 3, error: "AI provider unavailable (HTTP 503)" },
  ];

  it("gives each item its pick, a missing one as null", () => {
    const [first] = outcomesFrom(drafts, rows, picks);
    expect(first.items.map((item) => item.pick)).toEqual(["egg", null]);
    expect(first.failed).toBeUndefined();
  });

  it("marks a meal failed when its capture or its re-rank failed, or it has no re-rank record", () => {
    const outcomes = outcomesFrom(drafts, rows, picks);
    expect(outcomes.map((outcome) => outcome.failed ?? null)).toEqual([
      null,
      "capture: AI provider busy (HTTP 429)",
      "re-rank: AI provider unavailable (HTTP 503)",
      "re-rank: no record",
    ]);
  });

  it("leaves picks out, and marks only failed captures, without a picks file", () => {
    const outcomes = outcomesFrom(drafts, rows);
    expect(outcomes[0].items[0]).not.toHaveProperty("pick");
    expect(outcomes.map((outcome) => outcome.failed ?? null)).toEqual([null, "capture: AI provider busy (HTTP 429)", null, null]);
  });
});

describe("capturedMeals, commonMeals and failures", () => {
  const set: TestMeal[] = [1, 2, 3].map((id) => ({ id, text: `meal ${id}`, items: [] }));
  const a: MealOutcome[] = [{ mealId: 1, items: [] }, { mealId: 2, items: [], failed: "capture: 504" }, { mealId: 3, items: [] }];
  const b: MealOutcome[] = [{ mealId: 1, items: [] }, { mealId: 2, items: [] }, { mealId: 3, items: [], failed: "re-rank: 429" }];

  it("keeps a model's meals that did not fail", () => {
    expect(capturedMeals(set, a).map((meal) => meal.id)).toEqual([1, 3]);
    expect(capturedMeals(set, []).map((meal) => meal.id)).toEqual([]);
  });

  it("keeps the meals no model failed", () => {
    expect(commonMeals(set, [a, b]).map((meal) => meal.id)).toEqual([1]);
  });

  it("lists failed meals with their reasons", () => {
    expect(failures(b)).toEqual([{ mealId: 3, reason: "re-rank: 429" }]);
  });
});

describe("RULE_GRID", () => {
  it("covers scores 0.30 to 0.90 and four leads", () => {
    expect(RULE_GRID).toHaveLength(13 * 4);
    expect(RULE_GRID[0]).toEqual({ minScore: 0.3, minLead: 0 });
  });
});

describe("matchSql", () => {
  const sql = matchSql([{ id: 7, terms: [["egg's", "egg"]] }], 10);

  it("asks match_foods for the given number of candidates per item", () => {
    expect(sql).toContain("public.match_foods(m.items, 10)");
  });

  it("returns each candidate's name, detail and brand separately and in full, as production does", () => {
    expect(sql).toContain("json_build_array(x.id, x.score, x.kcal_per_100, x.name, x.detail, x.brand)");
    expect(sql).not.toContain("left(");
  });

  it("sends each meal's search terms as escaped jsonb", () => {
    expect(sql).toContain(`(7, '[{"search_terms":["egg''s","egg"]}]'::jsonb)`);
  });
});

describe("rerankCandidates", () => {
  it("keeps detail and brand separate, as production's candidates do", () => {
    expect(rerankCandidates([["a", 0.9, 52, "Apples", "raw, with skin", "Acme"]])).toEqual([
      { id: "a", name: "Apples", detail: "raw, with skin", brand: "Acme", kcal_per_100: 52 },
    ]);
  });

  it("gives null detail and brand when the query had none", () => {
    expect(rerankCandidates([["b", 0.8, 250, "Bagel", null, null], ["c", 0.7, 100, "Cola"]])).toEqual([
      { id: "b", name: "Bagel", detail: null, brand: null, kcal_per_100: 250 },
      { id: "c", name: "Cola", detail: null, brand: null, kcal_per_100: 100 },
    ]);
  });
});
