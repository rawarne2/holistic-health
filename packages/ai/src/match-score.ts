import { chooseMatch, type MatchRule } from "@hh/shared";
import type { RerankCandidate } from "./rerank";

/** One test meal: what was typed, and the database foods that would be right for each item (none = estimate). */
export type TestMeal = { id: number; text: string; items: { label: string; accept: { id: string; name: string }[] }[] };
/** A candidate from the measurement query: [food id, score, kcal per 100, name, detail, brand]. */
export type CompactCandidate = [id: string, score: number, kcal: number, name: string, detail?: string | null, brand?: string | null];
/**
 * One meal as a model captured it. `pick` is the re-rank's choice (a candidate id, or null for an
 * estimate); without it the rule decides. `failed` says why the meal has no usable result.
 */
export type MealOutcome = {
  mealId: number;
  items: { name: string; candidates: CompactCandidate[]; pick?: string | null }[];
  failed?: string;
};
export type MatchScore = { expected: number; right: number; aiItems: number; wrong: number; rightRate: number; wrongRate: number };
export type RuleResult = { rule: MatchRule; score: MatchScore };

const ratio = (part: number, whole: number) => (whole === 0 ? 0 : part / whole);

/**
 * Right: expected items (with acceptable foods) for which some AI item in the meal preselected one
 * of them, each AI item used once. Wrong: preselected AI items whose food is acceptable for no item in the meal.
 * An item's pick, when it has one, is its preselection; otherwise `rule` picks.
 */
export function scoreMatchSet(meals: TestMeal[], outcomes: MealOutcome[], rule: MatchRule): MatchScore {
  const byMeal = new Map(outcomes.map((outcome) => [outcome.mealId, outcome]));
  let expected = 0;
  let right = 0;
  let aiItems = 0;
  let wrong = 0;
  for (const meal of meals) {
    const chosen = (byMeal.get(meal.id)?.items ?? []).map((item) =>
      item.pick !== undefined
        ? item.pick
        : (chooseMatch(item.candidates.map(([id, score, kcal]) => ({ id, score, kcal_per_100: kcal })), rule)?.id ?? null),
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

type DraftRecord = { id: number; draft?: { kind: string; meal: { items: { name: string }[] } | null } | null; error?: string };
type MatchRecord = { m: number; i: number; c: CompactCandidate[] };
/** One meal's re-rank: a pick per item, or the error that stopped it. */
export type PicksRecord = { id: number; picks?: (string | null)[]; error?: string };

/**
 * Joins saved drafts with the measurement query's rows and, when given, the re-rank's picks.
 * Meals whose capture failed have no items. With picks, a meal whose re-rank failed or has no
 * record is marked failed too.
 */
export function outcomesFrom(drafts: DraftRecord[], rows: MatchRecord[], picks?: PicksRecord[]): MealOutcome[] {
  const byKey = new Map(rows.map((row) => [`${row.m}:${row.i}`, row.c]));
  const picksById = new Map((picks ?? []).map((record) => [record.id, record]));
  return drafts.map((record) => {
    const rerank = picks ? picksById.get(record.id) : undefined;
    const items = (record.draft?.kind === "meal" ? (record.draft.meal?.items ?? []) : []).map((item, index) => ({
      name: item.name,
      candidates: byKey.get(`${record.id}:${index}`) ?? [],
      ...(picks ? { pick: rerank?.picks?.[index] ?? null } : {}),
    }));
    const failed =
      record.error !== undefined
        ? `capture: ${record.error}`
        : picks && !rerank
          ? "re-rank: no record"
          : rerank?.error !== undefined
            ? `re-rank: ${rerank.error}`
            : undefined;
    return { mealId: record.id, items, ...(failed ? { failed } : {}) };
  });
}

const okIds = (outcomes: MealOutcome[]) => new Set(outcomes.filter((outcome) => !outcome.failed).map((outcome) => outcome.mealId));

/** The test meals a model has a usable result for: captured, and re-ranked if picks were given. */
export function capturedMeals(meals: TestMeal[], outcomes: MealOutcome[]): TestMeal[] {
  const ok = okIds(outcomes);
  return meals.filter((meal) => ok.has(meal.id));
}

/** The test meals every model has a usable result for, so models are compared on the same meals. */
export function commonMeals(meals: TestMeal[], outcomesByModel: MealOutcome[][]): TestMeal[] {
  const sets = outcomesByModel.map(okIds);
  return meals.filter((meal) => sets.every((ok) => ok.has(meal.id)));
}

/** The meals that failed, with why. */
export function failures(outcomes: MealOutcome[]): { mealId: number; reason: string }[] {
  return outcomes.flatMap((outcome) => (outcome.failed ? [{ mealId: outcome.mealId, reason: outcome.failed }] : []));
}

const sqlText = (text: string) => `'${text.replace(/'/g, "''")}'`;

/**
 * The measurement query: `match_foods` for every meal's items, as one JSON array of
 * {m: meal id, i: item index, c: candidates}. Each candidate keeps name, detail and brand apart,
 * as the capture route passes them to the re-rank.
 */
export function matchSql(meals: { id: number; terms: string[][] }[], perItem: number): string {
  const values = meals.map(
    (meal) => `(${meal.id}, ${sqlText(JSON.stringify(meal.terms.map((search_terms) => ({ search_terms }))))}::jsonb)`,
  );
  return `select json_agg(json_build_object('m', m.id, 'i', r.item_index, 'c', r.c) order by m.id, r.item_index) as result
  from (values ${values.join(",\n    ")}) as m(id, items)
 cross join lateral (
   select x.item_index,
          json_agg(json_build_array(x.id, x.score, x.kcal_per_100, x.name, x.detail, x.brand) order by x.rank) as c
     from public.match_foods(m.items, ${perItem}) x
    group by x.item_index
 ) r;\n`;
}

/** The re-rank's candidates for one item, from the measurement query's rows. */
export const rerankCandidates = (candidates: CompactCandidate[]): RerankCandidate[] =>
  candidates.map(([id, , kcal, name, detail, brand]) => ({ id, name, detail: detail ?? null, brand: brand ?? null, kcal_per_100: kcal }));
