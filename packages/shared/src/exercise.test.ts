import { describe, expect, it, vi } from "vitest";

import {
  chooseExercise,
  ExerciseSchema,
  groupExerciseRows,
  matchExercisesVia,
  type ExerciseCandidate,
  type ExerciseMatchRow,
} from "./exercise";

const candidate = (id: string, score: number): ExerciseCandidate => ({
  id,
  name: `Exercise ${id}`,
  kind: "weight_reps",
  equipment: "barbell",
  body_part: "chest",
  main_muscle: "mid_chest",
  secondary_muscles: ["upper_chest"],
  is_mine: false,
  score,
});

describe("chooseExercise", () => {
  it("chooses the top candidate when it is high and leads", () => {
    expect(chooseExercise([candidate("a", 0.9), candidate("b", 0.7)])?.id).toBe("a");
  });

  it("chooses nothing for a close pair, a low score, or no candidates", () => {
    expect(chooseExercise([candidate("a", 0.9), candidate("b", 0.85)])).toBeNull();
    expect(chooseExercise([candidate("a", 0.5)])).toBeNull();
    expect(chooseExercise([])).toBeNull();
  });
});

describe("groupExerciseRows", () => {
  it("orders by rank and drops rows past the count", () => {
    const row = (item_index: number, rank: number, id: string): ExerciseMatchRow => ({ ...candidate(id, 0.9), item_index, rank });
    const groups = groupExerciseRows([row(1, 1, "b1"), row(0, 2, "a2"), row(0, 1, "a1"), row(5, 1, "x")], 2);
    expect(groups.map((group) => group.map((c) => c.id))).toEqual([["a1", "a2"], ["b1"]]);
    expect(groups[0]![0]).not.toHaveProperty("item_index");
    expect(groups[0]![0]).not.toHaveProperty("rank");
  });
});

describe("ExerciseSchema", () => {
  it("rejects an unknown muscle", () => {
    const { score: _score, ...exercise } = candidate("a", 1);
    expect(ExerciseSchema.parse(exercise).main_muscle).toBe("mid_chest");
    expect(() => ExerciseSchema.parse({ ...exercise, main_muscle: "pecs" })).toThrow();
  });
});

describe("matchExercisesVia", () => {
  it("calls match_exercises once and groups the rows", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ ...candidate("a", 0.9), item_index: 0, rank: 1 }], error: null });
    const items = [
      { search_terms: ["bench press"], equipment: "barbell" },
      { search_terms: ["squat"], equipment: null },
    ];
    const groups = await matchExercisesVia({ rpc }, items, 4);
    expect(rpc).toHaveBeenCalledWith("match_exercises", { items, per_item: 4 });
    expect(groups.map((g) => g.length)).toEqual([1, 0]);
  });

  it("sends at most 20 items per call and keeps every item's candidates in order", async () => {
    // Echoes one candidate per received item, named for the item's search term.
    const rpc = vi.fn().mockImplementation(async (_fn: string, args: Record<string, unknown>) => {
      const chunk = args.items as { search_terms: string[] }[];
      return { data: chunk.map((item, i) => ({ ...candidate(item.search_terms[0]!, 0.9), item_index: i, rank: 1 })), error: null };
    });
    const items = Array.from({ length: 21 }, (_, i) => ({ search_terms: [`exercise ${i}`], equipment: null }));
    const groups = await matchExercisesVia({ rpc }, items, 4);
    expect(rpc).toHaveBeenCalledTimes(2);
    for (const [, args] of rpc.mock.calls) expect((args.items as unknown[]).length).toBeLessThanOrEqual(20);
    expect(groups).toHaveLength(21);
    expect(groups.map((group) => group.map((c) => c.id))).toEqual(items.map((item) => [item.search_terms[0]]));
  });

  it("skips the call for no items and throws on an error", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } });
    expect(await matchExercisesVia({ rpc }, [])).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
    await expect(matchExercisesVia({ rpc }, [{ search_terms: ["x"], equipment: null }])).rejects.toThrow("boom");
  });
});
