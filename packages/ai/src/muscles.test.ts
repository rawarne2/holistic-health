import { ALL_MUSCLE_IDS } from "@hh/shared";
import { describe, expect, it } from "vitest";
import { checkAssignment, musclesPrompt, type MuscleInput } from "./muscles";

const lateralRaise: MuscleInput = {
  id: "ex-lateral",
  name: "dumbbell lateral raise",
  equipment: "dumbbell",
  body_part: "shoulders",
  target: "delts",
  secondary_muscles: ["upper back"],
  group_main: "shoulders",
};
const run: MuscleInput = { id: "ex-run", name: "run", equipment: "body weight", body_part: "cardio", target: "cardiovascular system", secondary_muscles: [], group_main: null };

const answer = (overrides: Record<string, unknown> = {}) => ({ id: "ex-lateral", main: "side_delts", secondary: ["rear_delts"], confidence: "high" as const, ...overrides });

describe("checkAssignment", () => {
  it("keeps a detailed answer inside the target's group", () => {
    expect(checkAssignment(lateralRaise, answer(), ["upper_back"])).toEqual({
      id: "ex-lateral",
      main: "side_delts",
      secondary: ["rear_delts"],
      confidence: "high",
      review: false,
      reason: null,
      fallback: false,
    });
  });

  it("keeps but flags a main outside the target's group", () => {
    const checked = checkAssignment(lateralRaise, answer({ main: "upper_traps" }), []);
    expect(checked).toMatchObject({ main: "upper_traps", review: true, reason: "main outside target group", fallback: false });
  });

  it("flags low confidence for review without falling back", () => {
    const checked = checkAssignment(lateralRaise, answer({ confidence: "low" }), []);
    expect(checked).toMatchObject({ main: "side_delts", review: true, fallback: false });
  });

  it("falls back to the dataset's groups on an unknown id", () => {
    const checked = checkAssignment(lateralRaise, answer({ main: "pecs" }), ["upper_back"]);
    expect(checked).toMatchObject({ main: "shoulders", secondary: ["upper_back"], review: true, fallback: true });
  });

  it("falls back when there is no answer", () => {
    const checked = checkAssignment(lateralRaise, undefined, ["upper_back"]);
    expect(checked).toMatchObject({ main: "shoulders", secondary: ["upper_back"], review: true, fallback: true });
  });

  it("falls back on a null main for a non-cardio exercise", () => {
    const checked = checkAssignment(lateralRaise, answer({ main: null }), ["upper_back"]);
    expect(checked).toMatchObject({ main: "shoulders", secondary: ["upper_back"], review: true, fallback: true });
  });

  it("cleans the secondary list", () => {
    const checked = checkAssignment(lateralRaise, answer({ secondary: ["rear_delts", "rear_delts", "pecs", "shoulders", "front_delts"] }), []);
    expect(checked.secondary).toEqual(["rear_delts", "front_delts"]);
  });

  it("keeps a null main on a cardio exercise", () => {
    const checked = checkAssignment({ ...run, body_part: " Cardio " }, { id: "ex-run", main: null, secondary: [], confidence: "high" }, []);
    expect(checked).toMatchObject({ main: null, secondary: [], review: false, fallback: false });
  });

  it("falls back on a non-null main for a cardio exercise", () => {
    const checked = checkAssignment(run, { id: "ex-run", main: "quads", secondary: [], confidence: "high" }, ["calves"]);
    expect(checked).toMatchObject({ main: null, secondary: ["calves"], review: true, fallback: true });
  });
});

describe("musclesPrompt", () => {
  it("lists every exercise id and every muscle id", () => {
    const prompt = musclesPrompt([lateralRaise, run]);
    for (const id of ["ex-lateral", "ex-run", ...ALL_MUSCLE_IDS]) expect(prompt).toContain(id);
  });
});
