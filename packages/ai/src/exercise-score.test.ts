import { EXERCISE_MATCH_RULE } from "@hh/shared";
import { describe, expect, it } from "vitest";

import {
  bestExerciseRule,
  EXERCISE_RULE_GRID,
  scoreExerciseSet,
  sweepExerciseRules,
  type ExerciseLine,
  type ExerciseOutcome,
} from "./exercise-score";

// Candidate lists are best-first, as `match_exercises` returns them (rank 1 = highest score).
const cand = (...pairs: [string, number][]) => pairs.map(([source_ref, score]) => ({ source_ref, score }));
const line = (id: string, ...exercises: { name: string; acceptable: string[] }[]): ExerciseLine => ({ id, text: id, exercises });
const outcome = (lineId: string, ...exercises: { source_ref: string; score: number }[][]): ExerciseOutcome => ({
  lineId,
  exercises: exercises.map((candidates) => ({ candidates })),
});

describe("scoreExerciseSet", () => {
  it("counts a preselected acceptable exercise as right", () => {
    const lines = [line("l1", { name: "bench", acceptable: ["A"] })];
    const outcomes = [outcome("l1", cand(["A", 0.9], ["B", 0.7]))]; // A leads by 0.2 -> winner A
    const score = scoreExerciseSet(lines, outcomes, EXERCISE_MATCH_RULE);
    expect(score).toMatchObject({ expected: 1, right: 1, returned: 1, wrong: 0, choices: 0, rightAmongChoices: 0 });
  });

  it("counts a preselected non-acceptable exercise as wrong", () => {
    const lines = [line("l1", { name: "bench", acceptable: ["A"] })];
    const outcomes = [outcome("l1", cand(["C", 0.9], ["D", 0.5]))]; // winner C, not acceptable
    const score = scoreExerciseSet(lines, outcomes, EXERCISE_MATCH_RULE);
    expect(score).toMatchObject({ expected: 1, right: 0, returned: 1, wrong: 1, choices: 0 });
  });

  it("uses each returned exercise for at most one expected exercise", () => {
    // Two expected exercises both accept "A", but only one returned exercise wins "A".
    const lines = [line("l1", { name: "a", acceptable: ["A"] }, { name: "a2", acceptable: ["A"] })];
    const outcomes = [outcome("l1", cand(["A", 0.9]))];
    const score = scoreExerciseSet(lines, outcomes, EXERCISE_MATCH_RULE);
    // The one returned exercise can satisfy only one of the two expected.
    expect(score).toMatchObject({ expected: 2, right: 1, returned: 1, wrong: 0, choices: 0 });
  });

  it("counts a returned exercise with no winner as a choice, never right or wrong", () => {
    const lines = [line("l1", { name: "bench", acceptable: ["A"] })];
    const outcomes = [outcome("l1", cand(["A", 0.9], ["B", 0.85]))]; // lead 0.05 < 0.08 -> no winner
    const score = scoreExerciseSet(lines, outcomes, EXERCISE_MATCH_RULE);
    expect(score).toMatchObject({ expected: 1, right: 0, returned: 1, wrong: 0, choices: 1, rightAmongChoices: 1 });
  });

  it("counts rightAmongChoices only when an acceptable ref is in the top four", () => {
    const lines = [line("l1", { name: "bench", acceptable: ["A"] })];
    const outcomes = [outcome("l1", cand(["X", 0.9], ["Y", 0.85], ["Z", 0.84], ["W", 0.83], ["A", 0.8]))];
    const score = scoreExerciseSet(lines, outcomes, EXERCISE_MATCH_RULE);
    // No winner (0.05 lead), A is 5th -> outside the top 4.
    expect(score).toMatchObject({ choices: 1, rightAmongChoices: 0 });
  });

  it("counts a preselection on an acceptable-[] line as wrong", () => {
    const lines = [line("l1", { name: "tire flip", acceptable: [] })];
    const winner = [outcome("l1", cand(["Z", 0.9], ["Q", 0.5]))];
    expect(scoreExerciseSet(lines, winner, EXERCISE_MATCH_RULE)).toMatchObject({ expected: 0, right: 0, returned: 1, wrong: 1, choices: 0 });
    // The correct outcome for a missing exercise is choices / not-in-library, which is not wrong.
    const noWinner = [outcome("l1", cand(["Z", 0.9], ["Q", 0.85]))];
    expect(scoreExerciseSet(lines, noWinner, EXERCISE_MATCH_RULE)).toMatchObject({ expected: 0, wrong: 0, choices: 1 });
  });

  it("gives an exercise with no candidates no winner (a choice), not wrong", () => {
    const lines = [line("l1", { name: "tire flip", acceptable: [] })];
    const outcomes = [outcome("l1", [])];
    expect(scoreExerciseSet(lines, outcomes, EXERCISE_MATCH_RULE)).toMatchObject({ returned: 1, wrong: 0, choices: 1, rightAmongChoices: 0 });
  });
});

describe("sweepExerciseRules / bestExerciseRule", () => {
  it("sweeps minScore 0.4–0.9 and minLead 0–0.2 in steps of 0.05", () => {
    expect(EXERCISE_RULE_GRID).toHaveLength(11 * 5);
    expect(EXERCISE_RULE_GRID).toContainEqual({ minScore: 0.4, minLead: 0 });
    expect(EXERCISE_RULE_GRID).toContainEqual({ minScore: 0.9, minLead: 0.2 });
  });

  it("a stricter rule turns a borderline wrong match into a choice", () => {
    const lines = [line("l1", { name: "bench", acceptable: ["A"] })];
    const outcomes = [outcome("l1", cand(["C", 0.65], ["D", 0.5]))]; // winner C at minScore 0.6, not at 0.7
    const loose = scoreExerciseSet(lines, outcomes, { minScore: 0.6, minLead: 0.08 });
    const strict = scoreExerciseSet(lines, outcomes, { minScore: 0.7, minLead: 0.08 });
    expect(loose).toMatchObject({ wrong: 1, choices: 0 });
    expect(strict).toMatchObject({ wrong: 0, choices: 1 });
  });

  it("bestExerciseRule picks the highest right rate within the wrong budget", () => {
    const lines = [line("l1", { name: "bench", acceptable: ["A"] })];
    const outcomes = [outcome("l1", cand(["A", 0.9], ["B", 0.5]))];
    const results = sweepExerciseRules(lines, outcomes);
    const best = bestExerciseRule(results, 0.05);
    expect(best).not.toBeNull();
    expect(best!.score.right).toBe(1);
  });
});
