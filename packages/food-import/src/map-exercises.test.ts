import { describe, expect, it } from "vitest";
import { exerciseRow, groupLevelMuscles, kindFor, UnknownTargetError, type DatasetExercise } from "./map-exercises";

const exercise = (over: Partial<DatasetExercise> = {}): DatasetExercise => ({
  id: "0001",
  name: " 3/4 sit-up ",
  body_part: "waist",
  equipment: "body weight",
  target: "abs",
  secondary_muscles: ["hip flexors", "lower back"],
  instruction_steps: { en: ["Lie on your back.", "Sit up three quarters of the way."] },
  ...over,
});

describe("kindFor", () => {
  it("is cardio for the cardio body part", () => {
    expect(kindFor(exercise({ body_part: "cardio", equipment: "body weight", name: "jumping jack" }))).toBe("cardio");
  });

  it("is bodyweight for body weight equipment", () => {
    expect(kindFor(exercise())).toBe("bodyweight");
  });

  it("is hold for a hold word, which wins over bodyweight", () => {
    expect(kindFor(exercise({ name: "front plank", equipment: "body weight" }))).toBe("hold");
  });

  it.each(["dead hang", "front plank", "wall sit", "l-sit hold"])("is hold for %s", (name) => {
    expect(kindFor(exercise({ name, equipment: "body weight" }))).toBe("hold");
  });

  it("matches hold words as whole words, so hanging leg raise stays bodyweight", () => {
    expect(kindFor(exercise({ name: "hanging leg raise", equipment: "body weight" }))).toBe("bodyweight");
  });

  it.each(["hang clean", "hang snatch"])("keeps %s as weight_reps", (name) => {
    expect(kindFor(exercise({ name, equipment: "barbell" }))).toBe("weight_reps");
  });

  it("is weight_reps otherwise", () => {
    expect(kindFor(exercise({ name: "barbell curl", equipment: "barbell", target: "biceps" }))).toBe("weight_reps");
  });
});

describe("groupLevelMuscles", () => {
  it("maps the target and known secondary muscles and reports unknown ones", () => {
    const ex = exercise({ name: "push-up", target: "pectorals", secondary_muscles: ["triceps", "mystery"] });
    expect(groupLevelMuscles(ex)).toEqual({ main: "chest", secondary: ["triceps"], unknownSecondary: ["mystery"] });
  });

  it("maps the dataset's finer and synonym secondary names, and leaves body parts with no muscle unknown", () => {
    const ex = exercise({ target: "calves", secondary_muscles: ["soleus", "shins", "ankle stabilizers", "ankles", "feet"] });
    expect(groupLevelMuscles(ex)).toEqual({ main: "soleus", secondary: ["tibialis_anterior"], unknownSecondary: ["ankles", "feet"] });
    expect(groupLevelMuscles(exercise({ target: "delts", secondary_muscles: ["deltoids", "rotator cuff"] })).main).toBe("rotator_cuff");
    expect(groupLevelMuscles(exercise({ target: "pectorals", secondary_muscles: ["deltoids", "upper chest", "sternocleidomastoid"] }))).toEqual({
      main: "upper_chest",
      secondary: ["shoulders", "neck_flexors"],
      unknownSecondary: [],
    });
  });

  it("gives a null main for cardiovascular system", () => {
    expect(groupLevelMuscles(exercise({ target: "cardiovascular system", secondary_muscles: [] })).main).toBeNull();
  });

  it("throws UnknownTargetError for an unknown target", () => {
    expect(() => groupLevelMuscles(exercise({ target: "toes" }))).toThrow(UnknownTargetError);
  });

  it("matches secondary names case-insensitively and drops duplicates and the main muscle", () => {
    const ex = exercise({ target: "abs", secondary_muscles: ["Lower Back", "lower back", "core"] });
    expect(groupLevelMuscles(ex).secondary).toEqual(["lower_back"]);
  });
});

describe("exerciseRow", () => {
  it("fills the row from the dataset record", () => {
    expect(exerciseRow(exercise(), null)).toEqual({
      source: "exercisedb",
      source_ref: "0001",
      owner_id: null,
      name: "3/4 sit-up",
      kind: "bodyweight",
      body_part: "waist",
      equipment: "body weight",
      main_muscle: "abs",
      secondary_muscles: ["hip_flexors", "lower_back"],
      muscles_from_ai: false,
      instruction_steps: ["Lie on your back.", "Sit up three quarters of the way."],
    });
  });

  it("uses an assignment and flags muscles_from_ai", () => {
    const row = exerciseRow(exercise(), { id: "0001", main: "lower_abs", secondary: ["obliques"] });
    expect(row.main_muscle).toBe("lower_abs");
    expect(row.secondary_muscles).toEqual(["obliques"]);
    expect(row.muscles_from_ai).toBe(true);
  });

  it("gives a cardio exercise a null main muscle", () => {
    const row = exerciseRow(exercise({ body_part: "cardio", target: "cardiovascular system", secondary_muscles: [] }), null);
    expect(row.kind).toBe("cardio");
    expect(row.main_muscle).toBeNull();
  });

  it("drops the dataset muscles of a cardio exercise", () => {
    const row = exerciseRow(
      exercise({ body_part: "cardio", target: "quads", secondary_muscles: ["calves", "hamstrings"] }),
      null,
    );
    expect(row.kind).toBe("cardio");
    expect(row.main_muscle).toBeNull();
    expect(row.secondary_muscles).toEqual([]);
  });

  it("drops the AI-assigned muscles of a cardio exercise but still flags muscles_from_ai", () => {
    const row = exerciseRow(exercise({ body_part: "cardio" }), { id: "0001", main: "quads", secondary: ["calves"] });
    expect(row.main_muscle).toBeNull();
    expect(row.secondary_muscles).toEqual([]);
    expect(row.muscles_from_ai).toBe(true);
  });
});
