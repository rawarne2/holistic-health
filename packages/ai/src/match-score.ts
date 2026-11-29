import { chooseMatch, type MatchRule } from "@hh/shared";

/** One test meal: what was typed, and the database foods that would be right for each item (none = estimate). */
export type TestMeal = { id: number; text: string; items: { label: string; accept: { id: string; name: string }[] }[] };
/** A candidate from the measurement query: [food id, score, kcal per 100, name]. */
export type CompactCandidate = [string, number, number, string];
export type MealOutcome = { mealId: number; items: { name: string; candidates: CompactCandidate[] }[] };
export type MatchScore = { expected: number; right: number; aiItems: number; wrong: number; rightRate: number; wrongRate: number };
export type RuleResult = { rule: MatchRule; score: MatchScore };

const ratio = (part: number, whole: number) => (whole === 0 ? 0 : part / whole);

/**
 * Right: expected items (with acceptable foods) for which some AI item in the meal preselected one
 * of them, each AI item used once. Wrong: preselected AI items whose food is acceptable for no item in the meal.
 */
export function scoreMatchSet(meals: TestMeal[], outcomes: MealOutcome[], rule: MatchRule): MatchScore {
  const byMeal = new Map(outcomes.map((outcome) => [outcome.mealId, outcome]));
  let expected = 0;
  let right = 0;
  let aiItems = 0;
  let wrong = 0;
  for (const meal of meals) {
    const chosen = (byMeal.get(meal.id)?.items ?? []).map(
      (item) => chooseMatch(item.candidates.map(([id, score, kcal]) => ({ id, score, kcal_per_100: kcal })), rule)?.id ?? null,
    );
    aiItems += chosen.length;
    const used = new Set<number>();
    for (const want of meal.items) {
      if (want.accept.length === 0) continue;
      expected += 1;
      const ids = new Set(want.accept.map((food) => food.id));
      const hit = chosen.findIndex((id, index) => !used.has(index) && id !== null && ids.has(id));
      if (hit >= 0) {
        used.add(hit);
        right += 1;
      }
    }
    const acceptable = new Set(meal.items.flatMap((want) => want.accept.map((food) => food.id)));
    wrong += chosen.filter((id, index) => id !== null && !used.has(index) && !acceptable.has(id)).length;
  }
  return { expected, right, aiItems, wrong, rightRate: ratio(right, expected), wrongRate: ratio(wrong, aiItems) };
}

/** minScore 0.30 to 0.90 in steps of 0.05, each with a lead of 0, 0.02, 0.05 or 0.1. */
export const RULE_GRID: MatchRule[] = Array.from({ length: 13 }, (_, i) => Math.round((0.3 + i * 0.05) * 100) / 100).flatMap(
  (minScore) => [0, 0.02, 0.05, 0.1].map((minLead) => ({ minScore, minLead })),
);

export function sweepRules(meals: TestMeal[], outcomes: MealOutcome[], grid: MatchRule[] = RULE_GRID): RuleResult[] {
  return grid.map((rule) => ({ rule, score: scoreMatchSet(meals, outcomes, rule) }));
}

/** The highest right rate with wrong matches at `maxWrong` or less; ties go to the stricter rule. */
export function bestRule(results: RuleResult[], maxWrong = 0.05): RuleResult | null {
  const allowed = results.filter((result) => result.score.wrongRate <= maxWrong);
  allowed.sort(
    (a, b) =>
      b.score.rightRate - a.score.rightRate || b.rule.minScore - a.rule.minScore || b.rule.minLead - a.rule.minLead,
  );
  return allowed[0] ?? null;
}

type DraftRecord = { id: number; draft?: { kind: string; meal: { items: { name: string }[] } | null } | null };
type MatchRecord = { m: number; i: number; c: CompactCandidate[] };

/** Joins saved drafts with the measurement query's rows. Meals whose capture failed have no items. */
export function outcomesFrom(drafts: DraftRecord[], rows: MatchRecord[]): MealOutcome[] {
  const byKey = new Map(rows.map((row) => [`${row.m}:${row.i}`, row.c]));
  return drafts.map((record) => ({
    mealId: record.id,
    items: (record.draft?.kind === "meal" ? (record.draft.meal?.items ?? []) : []).map((item, index) => ({
      name: item.name,
      candidates: byKey.get(`${record.id}:${index}`) ?? [],
    })),
  }));
}
