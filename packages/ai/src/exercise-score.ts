import { chooseExercise, EXERCISE_CHOICES, type ExerciseCandidate, type MatchRule } from "@hh/shared";

/** One test line of lines.json: typed text and, per exercise, the library source_refs that would be right (none = should be choices or not-in-library). */
export type ExerciseLine = {
  id: string;
  text: string;
  exercises: { name: string; acceptable: string[] }[];
};

/** A line as a model captured and matched it: one candidate list per returned exercise, best first. */
export type ExerciseOutcome = {
  lineId: string;
  exercises: { candidates: { source_ref: string; score: number }[] }[];
};

/**
 * D26's counts over the set.
 * - `expected`: exercises with a non-empty acceptable list.
 * - `right`: expected exercises for which some returned exercise preselected an acceptable ref (each returned exercise used once).
 * - `returned`: returned exercises in all.
 * - `wrong`: preselected exercises acceptable for no expected exercise in their line.
 * - `choices`: returned exercises with no winner (candidates shown, or not-in-library).
 * - `rightAmongChoices`: of those, how many have an acceptable ref for their line in the top `EXERCISE_CHOICES`.
 */
export type ExerciseScore = {
  expected: number;
  right: number;
  returned: number;
  wrong: number;
  choices: number;
  rightAmongChoices: number;
};

export type ExerciseRuleResult = { rule: MatchRule; score: ExerciseScore };

/** Right rate over expected; 0 when nothing was expected. */
export const rightRate = (score: ExerciseScore) => (score.expected === 0 ? 0 : score.right / score.expected);
/** Wrong rate over returned exercises; 0 when none were returned. */
export const wrongRate = (score: ExerciseScore) => (score.returned === 0 ? 0 : score.wrong / score.returned);

/** The preselected source_ref for a candidate list, or null for "no winner" (choices / not-in-library). */
function chosenRef(candidates: { source_ref: string; score: number }[], rule: MatchRule): string | null {
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  // chooseExercise reads only `.score` and the order; carry the ref so we can read it back.
  const synthetic = sorted.map((c) => ({ source_ref: c.source_ref, score: c.score }) as unknown as ExerciseCandidate);
  const picked = chooseExercise(synthetic, rule);
  return picked ? (picked as unknown as { source_ref: string }).source_ref : null;
}

export function scoreExerciseSet(lines: ExerciseLine[], outcomes: ExerciseOutcome[], rule: MatchRule): ExerciseScore {
  const byLine = new Map(outcomes.map((o) => [o.lineId, o]));
  let expected = 0;
  let right = 0;
  let returned = 0;
  let wrong = 0;
  let choices = 0;
  let rightAmongChoices = 0;

  for (const line of lines) {
    const exercises = byLine.get(line.id)?.exercises ?? [];
    const chosen = exercises.map((ex) => chosenRef(ex.candidates, rule));
    returned += chosen.length;

    const acceptableInLine = new Set(line.exercises.flatMap((want) => want.acceptable));
    const used = new Set<number>();
    for (const want of line.exercises) {
      if (want.acceptable.length === 0) continue;
      expected += 1;
      const wanted = new Set(want.acceptable);
      const hit = chosen.findIndex((ref, index) => ref !== null && !used.has(index) && wanted.has(ref));
      if (hit >= 0) {
        used.add(hit);
        right += 1;
      }
    }

    chosen.forEach((ref, index) => {
      if (ref === null) {
        choices += 1;
        const topRefs = exercises[index]!.candidates.slice(0, EXERCISE_CHOICES).map((c) => c.source_ref);
        if (topRefs.some((top) => acceptableInLine.has(top))) rightAmongChoices += 1;
      } else if (!used.has(index) && !acceptableInLine.has(ref)) {
        wrong += 1;
      }
    });
  }

  return { expected, right, returned, wrong, choices, rightAmongChoices };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** minScore 0.40 to 0.90 and minLead 0 to 0.20, both in steps of 0.05. */
export const EXERCISE_RULE_GRID: MatchRule[] = Array.from({ length: 11 }, (_, i) => round(0.4 + i * 0.05)).flatMap((minScore) =>
  Array.from({ length: 5 }, (_, j) => round(j * 0.05)).map((minLead) => ({ minScore, minLead })),
);

export function sweepExerciseRules(lines: ExerciseLine[], outcomes: ExerciseOutcome[], grid: MatchRule[] = EXERCISE_RULE_GRID): ExerciseRuleResult[] {
  return grid.map((rule) => ({ rule, score: scoreExerciseSet(lines, outcomes, rule) }));
}

/** The highest right rate with wrong matches at `maxWrong` or less; ties go to the stricter rule. */
export function bestExerciseRule(results: ExerciseRuleResult[], maxWrong = 0.05): ExerciseRuleResult | null {
  const allowed = results.filter((result) => wrongRate(result.score) <= maxWrong);
  allowed.sort(
    (a, b) => rightRate(b.score) - rightRate(a.score) || b.rule.minScore - a.rule.minScore || b.rule.minLead - a.rule.minLead,
  );
  return allowed[0] ?? null;
}
