import { describe, expect, it } from "vitest";

import type { WorkoutDraft } from "./capture";
import { EXERCISE_CHOICES, type Exercise, type ExerciseCandidate } from "./exercise";
import { countMuscles, type CountedSet } from "./muscles";
import {
  canFinish,
  canLogSet,
  emptyWorkout,
  finishEndTime,
  isActive,
  isPlanned,
  isRunning,
  kindOf,
  nextSetPrefill,
  plannedSetsText,
  restSecondsLeft,
  saveWorkoutPayload,
  savedWorkoutByCapture,
  sessionFromCapture,
  workoutDisplayName,
  workoutReducer,
  type LoggedSet,
  type SessionExercise,
  type SetValues,
  type WorkoutAction,
  type WorkoutState,
} from "./workout";

const exercise = (over: Partial<Exercise> = {}): Exercise => ({
  id: "ex-1",
  name: "Bench press",
  kind: "weight_reps",
  equipment: null,
  body_part: null,
  main_muscle: "chest",
  secondary_muscles: [],
  is_mine: false,
  ...over,
});

const values = (over: Partial<SetValues> = {}): SetValues => ({
  reps: 8,
  weight: 155,
  weight_unit: "lb",
  seconds: null,
  distance: null,
  distance_unit: "mi",
  is_warmup: false,
  ...over,
});

const logged = (over: Partial<LoggedSet> = {}): LoggedSet => ({ ...values(), key: "s", logged_at: "2026-12-02T10:00:00.000Z", ...over });

const sessionExercise = (over: Partial<SessionExercise> = {}): SessionExercise => ({
  key: "k1",
  ref: { type: "library", exercise: exercise() },
  sets: [],
  queued: [],
  lastTime: null,
  candidates: [],
  captureId: null,
  ...over,
});

const NOW = "2026-12-02T10:00:00.000Z";
const at = (iso: string, plusSeconds: number) => new Date(new Date(iso).getTime() + plusSeconds * 1000).toISOString();

const run = (state: WorkoutState, ...actions: WorkoutAction[]) => actions.reduce(workoutReducer, state);

const liveWithBench = (): WorkoutState =>
  run(emptyWorkout, { type: "start", now: NOW }, { type: "addExercise", exercise: exercise(), lastTime: [], key: "k1" });

describe("workoutReducer", () => {
  it("start sets startedAt and live mode", () => {
    const state = workoutReducer(emptyWorkout, { type: "start", now: NOW });
    expect(state.mode).toBe("live");
    expect(state.startedAt).toBe(NOW);
    expect(state.exercises).toEqual([]);
  });

  it("startFrom adds library exercises with lastTime and no sets", () => {
    const last = [logged({ key: "a" })];
    let n = 0;
    const state = workoutReducer(emptyWorkout, {
      type: "startFrom",
      now: NOW,
      exercises: [{ exercise: exercise(), lastTime: last }, { exercise: exercise({ id: "ex-2", name: "Fly" }), lastTime: [] }],
      newKey: () => `key-${++n}`,
    });
    expect(state.startedAt).toBe(NOW);
    expect(state.exercises.map((e) => e.key)).toEqual(["key-1", "key-2"]);
    expect(state.exercises[0]!.lastTime).toEqual(last);
    expect(state.exercises.every((e) => e.sets.length === 0 && e.ref.type === "library")).toBe(true);
  });

  describe("planFrom", () => {
    const bench = exercise();
    const fly = exercise({ id: "ex-2", name: "Fly" });
    const last = [logged({ key: "a" })];
    const threeByEight = { sets: 3, reps_min: 8, reps_max: 12 };
    const keys = () => {
      let n = 0;
      return () => `key-${++n}`;
    };

    it("sets up a planned workout with the session's name and each exercise's plan", () => {
      const state = workoutReducer(emptyWorkout, {
        type: "planFrom",
        name: "Push day",
        exercises: [
          { exercise: bench, lastTime: last, plan: threeByEight },
          { exercise: fly, lastTime: [] },
        ],
        newKey: keys(),
      });
      expect(state).toMatchObject({ mode: "live", planned: true, startedAt: null, name: "Push day" });
      expect(state.exercises.map((e) => [e.key, e.lastTime, e.plan])).toEqual([
        ["key-1", last, threeByEight],
        ["key-2", [], null],
      ]);
    });

    it("has no name and no plan when neither is given", () => {
      const state = workoutReducer(emptyWorkout, { type: "planFrom", exercises: [{ exercise: bench, lastTime: [] }], newKey: keys() });
      expect(state.name).toBeNull();
      expect(state.exercises[0]!.plan).toBeNull();
    });

    it("keeps the plan when the exercise is changed", () => {
      const base = workoutReducer(emptyWorkout, {
        type: "planFrom",
        exercises: [{ exercise: bench, lastTime: [], plan: threeByEight }],
        newKey: keys(),
      });
      const state = run(base, { type: "replaceExercise", exerciseKey: "key-1", exercise: fly, lastTime: [] });
      expect(state.exercises[0]!.ref).toEqual({ type: "library", exercise: fly });
      expect(state.exercises[0]!.plan).toEqual(threeByEight);
    });

    it("restores a workout stored before exercises had a plan", () => {
      const stored = liveWithBench();
      expect(stored.exercises[0]).not.toHaveProperty("plan");
      const state = run(emptyWorkout, { type: "restore", state: stored });
      expect(state).toEqual(stored);
      expect(state.exercises[0]!.plan).toBeUndefined();
    });
  });

  it("logSet appends the set and starts a 120 s rest in live mode", () => {
    const state = run(liveWithBench(), { type: "logSet", exerciseKey: "k1", values: values(), key: "s1", now: NOW });
    expect(state.exercises[0]!.sets).toEqual([{ ...values(), key: "s1", logged_at: NOW }]);
    expect(state.rest).toEqual({ endsAt: at(NOW, 120) });
  });

  it("logSet sets no rest in edit mode", () => {
    const edit = workoutReducer(emptyWorkout, { type: "openForEdit", state: { ...liveWithBench(), workoutId: "w1" } });
    const state = run(edit, { type: "logSet", exerciseKey: "k1", values: values(), key: "s1", now: NOW });
    expect(state.mode).toBe("edit");
    expect(state.exercises[0]!.sets).toHaveLength(1);
    expect(state.rest).toBeNull();
  });

  it("logSet ignores values that cannot be logged", () => {
    const base = liveWithBench();
    const state = run(base, { type: "logSet", exerciseKey: "k1", values: values({ reps: null }), key: "s1", now: NOW });
    expect(state).toBe(base);
  });

  it("editSet, removeSet and removeExercise change only the target", () => {
    let state = run(
      liveWithBench(),
      { type: "logSet", exerciseKey: "k1", values: values(), key: "s1", now: NOW },
      { type: "logSet", exerciseKey: "k1", values: values({ reps: 6 }), key: "s2", now: NOW },
    );
    state = run(state, { type: "editSet", exerciseKey: "k1", setKey: "s1", values: values({ reps: 10, is_warmup: true }) });
    expect(state.exercises[0]!.sets[0]).toMatchObject({ key: "s1", reps: 10, is_warmup: true, logged_at: NOW });
    state = run(state, { type: "removeSet", exerciseKey: "k1", setKey: "s1" });
    expect(state.exercises[0]!.sets.map((s) => s.key)).toEqual(["s2"]);
    state = run(state, { type: "removeExercise", exerciseKey: "k1" });
    expect(state.exercises).toEqual([]);
  });

  it("setName, setTimes, clear and restore", () => {
    let state = run(liveWithBench(), { type: "setName", name: "Push day" }, { type: "setTimes", startedAt: "a", endedAt: "b" });
    expect(state).toMatchObject({ name: "Push day", startedAt: "a", endedAt: "b" });
    const saved = state;
    state = run(state, { type: "clear" });
    expect(state).toEqual(emptyWorkout);
    expect(run(state, { type: "restore", state: saved })).toEqual(saved);
  });

  it("addFromCapture appends the items", () => {
    const item = sessionExercise({ key: "c1", captureId: "cap" });
    const state = run(liveWithBench(), { type: "addFromCapture", items: [item] });
    expect(state.exercises.map((e) => e.key)).toEqual(["k1", "c1"]);
  });

  describe("replaceExercise", () => {
    const fly = exercise({ id: "ex-2", name: "Cable fly" });
    const flyLast = [logged({ key: "f1", reps: 12, weight: 30 })];

    it("swaps a library exercise in place, with the new last time, keeping its key and logged sets", () => {
      const base = run(
        liveWithBench(),
        { type: "addExercise", exercise: exercise({ id: "ex-3", name: "Squat" }), lastTime: [], key: "k2" },
        { type: "logSet", exerciseKey: "k1", values: values(), key: "s1", now: NOW },
      );
      const state = run(base, { type: "replaceExercise", exerciseKey: "k1", exercise: fly, lastTime: flyLast });
      expect(state.exercises.map((e) => e.key)).toEqual(["k1", "k2"]);
      const ex = state.exercises[0]!;
      expect(ex.ref).toEqual({ type: "library", exercise: fly });
      expect(ex.lastTime).toEqual(flyLast);
      expect(ex.sets).toEqual(base.exercises[0]!.sets);
      expect(state.exercises[1]).toBe(base.exercises[1]);
    });

    it("turns a pending exercise into the library exercise, keeping its sets and capture", () => {
      const pending = { name: "Zzq flips", kind: "weight_reps" as const, main_muscle: null, secondary_muscles: [] };
      const base = run(emptyWorkout, { type: "start", now: NOW }, {
        type: "addFromCapture",
        items: [sessionExercise({ key: "p1", ref: { type: "pending", pending }, sets: [logged({ key: "s1" })], captureId: "cap" })],
      });
      const ex = run(base, { type: "replaceExercise", exerciseKey: "p1", exercise: fly, lastTime: flyLast }).exercises[0]!;
      expect(ex.ref).toEqual({ type: "library", exercise: fly });
      expect(ex.sets.map((s) => s.key)).toEqual(["s1"]);
      expect(ex.captureId).toBe("cap");
    });

    it("leaves a choosing exercise and an unknown key alone", () => {
      const pending = { name: "Cable fly", kind: "weight_reps" as const, main_muscle: "chest" as const, secondary_muscles: [] };
      const base = run(emptyWorkout, { type: "start", now: NOW }, {
        type: "addFromCapture",
        items: [sessionExercise({ key: "c1", ref: { type: "choosing", pending, candidates: [] }, queued: [values()] })],
      });
      expect(run(base, { type: "replaceExercise", exerciseKey: "c1", exercise: fly, lastTime: [] })).toBe(base);
      expect(run(base, { type: "replaceExercise", exerciseKey: "nope", exercise: fly, lastTime: [] })).toBe(base);
    });
  });

  describe("choosing", () => {
    const pending = { name: "Cable fly", kind: "weight_reps" as const, main_muscle: "chest" as const, secondary_muscles: [] };
    const choosing = (): WorkoutState =>
      run(emptyWorkout, { type: "start", now: NOW }, {
        type: "addFromCapture",
        items: [
          sessionExercise({
            key: "c1",
            ref: { type: "choosing", pending, candidates: [] },
            queued: [values(), values({ reps: 6 })],
          }),
        ],
      });

    it("choose makes the exercise a library one and logs queued sets in order", () => {
      const lib = exercise({ id: "ex-9", name: "Cable fly" });
      const state = run(choosing(), { type: "choose", exerciseKey: "c1", exercise: lib, lastTime: [], now: NOW });
      const ex = state.exercises[0]!;
      expect(ex.ref).toEqual({ type: "library", exercise: lib });
      expect(ex.queued).toEqual([]);
      expect(ex.sets.map((s) => [s.reps, s.logged_at])).toEqual([[8, NOW], [6, NOW]]);
      expect(new Set(ex.sets.map((s) => s.key)).size).toBe(2);
    });

    it("notInLibrary makes the exercise pending and logs queued sets", () => {
      const state = run(choosing(), { type: "notInLibrary", exerciseKey: "c1", now: NOW });
      const ex = state.exercises[0]!;
      expect(ex.ref).toEqual({ type: "pending", pending });
      expect(ex.queued).toEqual([]);
      expect(ex.sets).toHaveLength(2);
    });
  });
});

describe("plannedSetsText", () => {
  it("gives the sets and the rep range", () => {
    expect(plannedSetsText({ sets: 3, reps_min: 8, reps_max: 12 }, "weight_reps")).toBe("3 x 8 to 12");
    expect(plannedSetsText({ sets: 3, reps_min: 8, reps_max: 8 }, "bodyweight")).toBe("3 x 8");
    expect(plannedSetsText({ sets: 1, reps_min: 5, reps_max: 5 }, "weight_reps")).toBe("1 x 5");
  });

  it("gives sets alone without reps, and for a hold or cardio", () => {
    expect(plannedSetsText({ sets: 3, reps_min: null, reps_max: null }, "weight_reps")).toBe("3 sets");
    expect(plannedSetsText({ sets: 1, reps_min: null, reps_max: null }, "bodyweight")).toBe("1 set");
    expect(plannedSetsText({ sets: 3, reps_min: 8, reps_max: 12 }, "hold")).toBe("3 sets");
    expect(plannedSetsText({ sets: 1, reps_min: 8, reps_max: 12 }, "cardio")).toBe("1 set");
  });
});

describe("rest timer", () => {
  const logged1 = () => run(liveWithBench(), { type: "logSet", exerciseKey: "k1", values: values(), key: "s1", now: NOW });

  it("counts down from 120", () => {
    expect(restSecondsLeft(logged1(), new Date(NOW))).toBe(120);
    expect(restSecondsLeft(logged1(), new Date(at(NOW, 100)))).toBe(20);
  });

  it("is null with no rest and once endsAt has passed", () => {
    expect(restSecondsLeft(liveWithBench(), new Date(NOW))).toBeNull();
    expect(restSecondsLeft(logged1(), new Date(at(NOW, 121)))).toBeNull();
    expect(restSecondsLeft(logged1(), new Date(at(NOW, 600)))).toBeNull();
  });

  it("restAdjust moves endsAt and never sets it before now", () => {
    const plus = run(logged1(), { type: "restAdjust", deltaSeconds: 15, now: NOW });
    expect(plus.rest).toEqual({ endsAt: at(NOW, 135) });
    const later = at(NOW, 110);
    const minus = run(logged1(), { type: "restAdjust", deltaSeconds: -15, now: later });
    expect(new Date(minus.rest!.endsAt).getTime()).toBeGreaterThanOrEqual(new Date(later).getTime());
    const far = run(logged1(), { type: "restAdjust", deltaSeconds: -15, now: at(NOW, 119) });
    expect(new Date(far.rest!.endsAt).getTime()).toBe(new Date(at(NOW, 119)).getTime());
  });

  it("restSkip clears it", () => {
    expect(run(logged1(), { type: "restSkip" }).rest).toBeNull();
  });
});

describe("nextSetPrefill", () => {
  it("repeats the last logged set", () => {
    const ex = sessionExercise({ sets: [logged({ reps: 8, weight: 155, is_warmup: true })] });
    expect(nextSetPrefill(ex)).toEqual(values({ is_warmup: false }));
  });

  it("uses last time by position, keeping its unit", () => {
    const lastTime = [
      logged({ reps: 10, weight: 135, weight_unit: "kg" }),
      logged({ reps: 8, weight: 155, weight_unit: "kg" }),
      logged({ reps: 6, weight: 165, weight_unit: "kg" }),
    ];
    expect(nextSetPrefill(sessionExercise({ lastTime }))).toMatchObject({ reps: 10, weight: 135, weight_unit: "kg", is_warmup: false });
    const one = sessionExercise({ lastTime, sets: [logged({ reps: 10, weight: 140, weight_unit: "lb" })] });
    expect(nextSetPrefill(one)).toMatchObject({ reps: 8, weight: 155, weight_unit: "kg", is_warmup: false });
    const three = sessionExercise({
      lastTime,
      sets: [logged({ reps: 10, weight: 140 }), logged({ reps: 9, weight: 145 }), logged({ reps: 7, weight: 150, is_warmup: true })],
    });
    expect(nextSetPrefill(three)).toMatchObject({ reps: 7, weight: 150, weight_unit: "lb", is_warmup: false });
  });

  it("is empty with lb and mi when there is nothing to copy", () => {
    expect(nextSetPrefill(sessionExercise())).toEqual({
      reps: null,
      weight: null,
      weight_unit: "lb",
      seconds: null,
      distance: null,
      distance_unit: "mi",
      is_warmup: false,
    });
  });
});

describe("canLogSet and kindOf", () => {
  const withKind = (kind: Exercise["kind"]) => sessionExercise({ ref: { type: "library", exercise: exercise({ kind }) } });

  it("weight_reps needs reps and weight", () => {
    const ex = withKind("weight_reps");
    expect(canLogSet(ex, values())).toBe(true);
    expect(canLogSet(ex, values({ reps: 0 }))).toBe(false);
    expect(canLogSet(ex, values({ weight: null }))).toBe(false);
    expect(canLogSet(ex, values({ weight: 0 }))).toBe(false);
  });

  it("bodyweight needs reps only", () => {
    const ex = withKind("bodyweight");
    expect(canLogSet(ex, values({ weight: null }))).toBe(true);
    expect(canLogSet(ex, values({ reps: null }))).toBe(false);
  });

  it("hold and cardio need seconds", () => {
    for (const kind of ["hold", "cardio"] as const) {
      const ex = withKind(kind);
      expect(canLogSet(ex, values({ reps: null, weight: null, seconds: 30 }))).toBe(true);
      expect(canLogSet(ex, values({ seconds: 0 }))).toBe(false);
      expect(canLogSet(ex, values({ seconds: null }))).toBe(false);
    }
  });

  it("is false while choosing, and kindOf reads the pending kind", () => {
    const pending = { name: "X", kind: "hold" as const, main_muscle: null, secondary_muscles: [] };
    const ex = sessionExercise({ ref: { type: "choosing", pending, candidates: [] } });
    expect(canLogSet(ex, values({ seconds: 30 }))).toBe(false);
    expect(kindOf(ex)).toBe("hold");
    expect(kindOf(sessionExercise({ ref: { type: "pending", pending } }))).toBe("hold");
    expect(kindOf(withKind("cardio"))).toBe("cardio");
  });
});

describe("finish rules", () => {
  const stateWithSetAt = (loggedAt: string): WorkoutState => ({
    ...liveWithBench(),
    exercises: [sessionExercise({ sets: [logged({ logged_at: loggedAt })] })],
  });
  const now = new Date(NOW);

  it("finishEndTime is now when the last set is recent", () => {
    expect(finishEndTime(stateWithSetAt(at(NOW, -600)), now)).toEqual(now);
  });

  it("finishEndTime is last set + 2 min when it is over 30 min old", () => {
    const last = at(NOW, -3 * 3600);
    expect(finishEndTime(stateWithSetAt(last), now).toISOString()).toBe(at(last, 120));
  });

  it("finishEndTime uses the newest set across exercises and is now with none", () => {
    const state: WorkoutState = {
      ...liveWithBench(),
      exercises: [
        sessionExercise({ key: "a", sets: [logged({ logged_at: at(NOW, -7200) })] }),
        sessionExercise({ key: "b", sets: [logged({ logged_at: at(NOW, -60) })] }),
      ],
    };
    expect(finishEndTime(state, now)).toEqual(now);
    expect(finishEndTime(liveWithBench(), now)).toEqual(now);
  });

  it("canFinish needs a set and no choosing exercise", () => {
    expect(canFinish(liveWithBench())).toBe(false);
    expect(canFinish(stateWithSetAt(NOW))).toBe(true);
    const pending = { name: "X", kind: "weight_reps" as const, main_muscle: null, secondary_muscles: [] };
    const withChoosing: WorkoutState = {
      ...stateWithSetAt(NOW),
      exercises: [...stateWithSetAt(NOW).exercises, sessionExercise({ key: "c", ref: { type: "choosing", pending, candidates: [] } })],
    };
    expect(canFinish(withChoosing)).toBe(false);
  });
});

describe("saveWorkoutPayload", () => {
  it("drops empty exercises, splits library and pending, keeps set order", () => {
    const pending = { name: "Sled push", kind: "cardio" as const, main_muscle: null, secondary_muscles: [] };
    const state: WorkoutState = {
      ...liveWithBench(),
      exercises: [
        sessionExercise({ key: "a", sets: [logged({ key: "1", reps: 5 }), logged({ key: "2", reps: 3 })] }),
        sessionExercise({ key: "empty" }),
        sessionExercise({ key: "p", ref: { type: "pending", pending }, sets: [logged({ key: "3", reps: null, weight: null, seconds: 60 })] }),
      ],
    };
    const payload = saveWorkoutPayload(state);
    expect(payload).toHaveLength(2);
    expect(payload[0]!.exercise_id).toBe("ex-1");
    expect(payload[0]!.new_exercise).toBeNull();
    expect(payload[0]!.sets.map((s) => s.reps)).toEqual([5, 3]);
    expect(payload[0]!.sets[0]).not.toHaveProperty("key");
    expect(payload[0]!.sets[0]).toHaveProperty("logged_at");
    expect(payload[1]!.exercise_id).toBeNull();
    expect(payload[1]!.new_exercise).toEqual(pending);
  });
});

describe("saveWorkoutPayload muscles", () => {
  it("cleans a pending exercise's muscles so a group and its detailed muscle are never stored together", () => {
    const pending = { name: "Cable fly", kind: "weight_reps" as const, main_muscle: "chest" as const, secondary_muscles: ["upper_chest" as const, "shoulders" as const, "front_delts" as const] };
    const state: WorkoutState = { ...liveWithBench(), exercises: [sessionExercise({ ref: { type: "pending", pending }, sets: [logged()] })] };
    const sent = saveWorkoutPayload(state)[0]!.new_exercise!;
    expect(sent.main_muscle).toBe("upper_chest");
    expect(sent.secondary_muscles).toEqual(["front_delts"]);
  });
});

describe("savedWorkoutByCapture", () => {
  const savedOf = (id: string, name: string) => ({ exercise_id: id, name, sets: [{ ...values(), logged_at: "2026-12-02T10:00:00.000Z" }] });

  it("gives each capture only its own exercises, skipping empty ones and ones from no capture", () => {
    const exercises = [
      sessionExercise({ key: "a", captureId: "c1", sets: [logged()] }),
      sessionExercise({ key: "empty", captureId: "c1" }),
      sessionExercise({ key: "b", captureId: "c2", sets: [logged()] }),
      sessionExercise({ key: "c", captureId: null, sets: [logged()] }),
      sessionExercise({ key: "d", captureId: "c1", sets: [logged()] }),
    ];
    const saved = [savedOf("e-a", "A"), savedOf("e-b", "B"), savedOf("e-c", "C"), savedOf("e-d", "D")];
    expect(savedWorkoutByCapture(exercises, saved)).toEqual([
      { captureId: "c1", exercises: [saved[0], saved[3]] },
      { captureId: "c2", exercises: [saved[1]] },
    ]);
  });

  it("returns nothing when the saved exercises do not line up with the session's", () => {
    const exercises = [sessionExercise({ captureId: "c1", sets: [logged()] })];
    expect(savedWorkoutByCapture(exercises, [])).toEqual([]);
  });
});

describe("workoutDisplayName", () => {
  const sets = (main: CountedSet["main_muscle"], n: number): CountedSet[] =>
    Array.from({ length: n }, () => ({ is_warmup: false, main_muscle: main, secondary_muscles: [] }));

  it("names the workout by its top two groups", () => {
    const counts = countMuscles([...sets("chest", 6), ...sets("triceps", 3), ...sets("biceps", 1)]);
    expect(workoutDisplayName(null, counts)).toBe("Chest & triceps");
  });

  it("uses one group when only one is trained, and multi-word groups read naturally", () => {
    expect(workoutDisplayName(null, countMuscles(sets("upper_back", 2)))).toBe("Upper back");
    expect(workoutDisplayName(null, countMuscles([...sets("chest", 3), ...sets("upper_back", 2)]))).toBe("Chest & upper back");
  });

  it("prefers a stored name", () => {
    expect(workoutDisplayName("Leg day", countMuscles(sets("chest", 3)))).toBe("Leg day");
  });

  it("falls back to Workout", () => {
    expect(workoutDisplayName(null, countMuscles([]))).toBe("Workout");
    expect(workoutDisplayName("  ", countMuscles([]))).toBe("Workout");
  });
});

describe("sessionFromCapture", () => {
  const draftSet = { reps: 8, weight: 155, weight_unit: "lb" as const, duration_seconds: null, distance: null, distance_unit: "mi" as const, is_warmup: false };
  const draftBench = {
    name: "Bench press",
    search_terms: ["barbell bench press"],
    equipment: "barbell",
    kind: "weight_reps" as const,
    main_muscle: "mid_chest",
    secondary_muscles: ["front_delts"],
    sets: [draftSet, { ...draftSet, reps: 6, weight: 165 }],
  };
  const candidate = (id: string, score: number): ExerciseCandidate => ({ ...exercise({ id, name: `Exercise ${id}` }), score });
  const keys = () => {
    let n = 0;
    return () => `k${++n}`;
  };
  const NOW_DATE = new Date(NOW);

  it("makes a library exercise from a clear winner and logs its draft sets at now", () => {
    const candidates = [candidate("a", 0.95), candidate("b", 0.5)];
    const [item] = sessionFromCapture({ exercises: [draftBench] }, [candidates], "cap-1", keys(), NOW_DATE);
    expect(item!.ref).toEqual({ type: "library", exercise: candidates[0] });
    expect(item!.key).toBe("k1");
    expect(item!.captureId).toBe("cap-1");
    expect(item!.queued).toEqual([]);
    expect(item!.candidates).toEqual(candidates);
    expect(item!.lastTime).toBeNull();
    expect(item!.sets.map((s) => [s.reps, s.weight, s.logged_at])).toEqual([
      [8, 155, NOW],
      [6, 165, NOW],
    ]);
    expect(new Set(item!.sets.map((s) => s.key)).size).toBe(2);
  });

  it("maps a draft set to set values, renaming duration_seconds to seconds", () => {
    const run30 = { ...draftBench, kind: "cardio" as const, sets: [{ ...draftSet, reps: null, weight: null, duration_seconds: 1800, distance: 3, distance_unit: "km" as const }] };
    const [item] = sessionFromCapture({ exercises: [run30] }, [[candidate("a", 0.95)]], null, keys(), NOW_DATE);
    expect(item!.captureId).toBeNull();
    expect(item!.sets[0]).toMatchObject({ reps: null, weight: null, seconds: 1800, distance: 3, distance_unit: "km", is_warmup: false });
    expect(item!.sets[0]).not.toHaveProperty("duration_seconds");
  });

  it("asks the user to choose when candidates have no winner, queues the sets, and offers the top choices", () => {
    const candidates = [0.7, 0.68, 0.66, 0.64, 0.62].map((score, i) => candidate(`c${i}`, score));
    const [item] = sessionFromCapture({ exercises: [draftBench] }, [candidates], "cap-1", keys(), NOW_DATE);
    expect(item!.ref).toEqual({
      type: "choosing",
      pending: { name: "Bench press", kind: "weight_reps", main_muscle: "mid_chest", secondary_muscles: ["front_delts"] },
      candidates: candidates.slice(0, EXERCISE_CHOICES),
    });
    expect(item!.sets).toEqual([]);
    expect(item!.queued).toHaveLength(2);
    expect(item!.queued[1]).toMatchObject({ reps: 6, weight: 165, seconds: null });
    expect(item!.candidates).toEqual(candidates);
  });

  it("makes a pending exercise, with its sets logged, when nothing matched", () => {
    const [item] = sessionFromCapture({ exercises: [draftBench] }, [[]], "cap-1", keys(), NOW_DATE);
    expect(item!.ref).toEqual({
      type: "pending",
      pending: { name: "Bench press", kind: "weight_reps", main_muscle: "mid_chest", secondary_muscles: ["front_delts"] },
    });
    expect(item!.sets).toHaveLength(2);
    expect(item!.queued).toEqual([]);
    expect(item!.candidates).toEqual([]);
  });

  it("treats a low-scoring top candidate as no winner", () => {
    const [item] = sessionFromCapture({ exercises: [draftBench] }, [[candidate("a", 0.3)]], null, keys(), NOW_DATE);
    expect(item!.ref.type).toBe("choosing");
  });

  it("keeps a machine photo with no sets as an exercise with none", () => {
    const machine: WorkoutDraft = { exercises: [{ ...draftBench, sets: [] }] };
    const [item] = sessionFromCapture(machine, [[candidate("a", 0.95)]], null, keys(), NOW_DATE);
    expect(item!.ref.type).toBe("library");
    expect(item!.sets).toEqual([]);
    expect(item!.queued).toEqual([]);
  });

  it("builds one session exercise per draft exercise, each with its own key and candidates", () => {
    const squat = { ...draftBench, name: "Squat", sets: [] };
    const out = sessionFromCapture({ exercises: [draftBench, squat] }, [[candidate("a", 0.95)], []], null, keys(), NOW_DATE);
    expect(out.map((e) => e.key)).toEqual(["k1", "k2"]);
    expect(out.map((e) => e.ref.type)).toEqual(["library", "pending"]);
  });

  it("drops muscle ids it does not know from a pending exercise", () => {
    const odd = { ...draftBench, main_muscle: "pecs", secondary_muscles: ["pecs", "front_delts"] };
    const [item] = sessionFromCapture({ exercises: [odd] }, [[]], null, keys(), NOW_DATE);
    expect(item!.ref).toMatchObject({ pending: { main_muscle: null, secondary_muscles: ["front_delts"] } });
  });
});

describe("planned workout", () => {
  const LATER = at(NOW, 600);
  const planned = (): WorkoutState =>
    run(emptyWorkout, { type: "plan" }, { type: "addExercise", exercise: exercise(), lastTime: [], key: "k1" });

  it("plan gives an empty live workout that is planned and not started", () => {
    const state = workoutReducer(emptyWorkout, { type: "plan" });
    expect(state).toMatchObject({ mode: "live", planned: true, startedAt: null, exercises: [] });
    expect(isPlanned(state)).toBe(true);
    expect(isRunning(state)).toBe(false);
    expect(isActive(state)).toBe(true);
  });

  it("planFrom adds library exercises with lastTime and no sets, still planned with no start time", () => {
    const last = [logged({ key: "a" })];
    let n = 0;
    const state = workoutReducer(emptyWorkout, {
      type: "planFrom",
      exercises: [{ exercise: exercise(), lastTime: last }, { exercise: exercise({ id: "ex-2", name: "Fly" }), lastTime: [] }],
      newKey: () => `key-${++n}`,
    });
    expect(state).toMatchObject({ mode: "live", planned: true, startedAt: null });
    expect(state.exercises.map((e) => e.key)).toEqual(["key-1", "key-2"]);
    expect(state.exercises[0]!.lastTime).toEqual(last);
    expect(state.exercises.every((e) => e.sets.length === 0 && e.ref.type === "library")).toBe(true);
  });

  it("addExercise, setName and removeExercise work while planned and keep it planned", () => {
    let state = run(
      planned(),
      { type: "addExercise", exercise: exercise({ id: "ex-2", name: "Fly" }), lastTime: [], key: "k2" },
      { type: "setName", name: "Push day" },
    );
    expect(state.exercises.map((e) => e.key)).toEqual(["k1", "k2"]);
    expect(state.name).toBe("Push day");
    state = run(state, { type: "removeExercise", exerciseKey: "k1" });
    expect(state.exercises.map((e) => e.key)).toEqual(["k2"]);
    expect(state).toMatchObject({ planned: true, startedAt: null });
  });

  it("begin sets startedAt and clears planned; a second begin keeps the first start time", () => {
    const begun = run(planned(), { type: "begin", now: NOW });
    expect(begun).toMatchObject({ planned: false, startedAt: NOW });
    expect(isRunning(begun)).toBe(true);
    expect(isPlanned(begun)).toBe(false);
    expect(isActive(begun)).toBe(true);
    expect(run(begun, { type: "begin", now: LATER }).startedAt).toBe(NOW);
  });

  it("logSet on a planned workout begins it at the set's time, logs the set and starts the rest", () => {
    const state = run(planned(), { type: "logSet", exerciseKey: "k1", values: values(), key: "s1", now: LATER });
    expect(state).toMatchObject({ planned: false, startedAt: LATER });
    expect(state.exercises[0]!.sets).toEqual([{ ...values(), key: "s1", logged_at: LATER }]);
    expect(state.rest).toEqual({ endsAt: at(LATER, 120) });
  });

  it("canFinish is false while planned", () => {
    expect(canFinish(planned())).toBe(false);
  });

  it("begin does nothing on an empty workout or an edit-mode workout", () => {
    expect(run(emptyWorkout, { type: "begin", now: NOW })).toBe(emptyWorkout);
    const edit = workoutReducer(emptyWorkout, { type: "openForEdit", state: { ...liveWithBench(), workoutId: "w1" } });
    expect(run(edit, { type: "begin", now: LATER })).toBe(edit);
  });

  it("addFromCapture with logged sets begins a planned workout at the earliest new set", () => {
    const early = at(NOW, -300);
    const state = run(planned(), {
      type: "addFromCapture",
      items: [
        sessionExercise({ key: "c1", captureId: "cap", sets: [logged({ key: "c1-s0", logged_at: NOW })] }),
        sessionExercise({ key: "c2", captureId: "cap", sets: [logged({ key: "c2-s0", logged_at: early })] }),
      ],
    });
    expect(state).toMatchObject({ planned: false, startedAt: early });
    expect(state.exercises.map((e) => e.key)).toEqual(["k1", "c1", "c2"]);
    expect(canFinish(state)).toBe(true);
  });

  it("addFromCapture with no logged sets keeps a planned workout planned", () => {
    const pending = { name: "Cable fly", kind: "weight_reps" as const, main_muscle: "chest" as const, secondary_muscles: [] };
    const state = run(planned(), {
      type: "addFromCapture",
      items: [sessionExercise({ key: "c1", ref: { type: "choosing", pending, candidates: [] }, queued: [values()] })],
    });
    expect(state).toMatchObject({ planned: true, startedAt: null });
    expect(state.exercises.map((e) => e.key)).toEqual(["k1", "c1"]);
  });

  it("an invalid logSet leaves a planned workout planned", () => {
    const pending = { name: "Cable fly", kind: "weight_reps" as const, main_muscle: "chest" as const, secondary_muscles: [] };
    const base = run(planned(), {
      type: "addFromCapture",
      items: [sessionExercise({ key: "c1", ref: { type: "choosing", pending, candidates: [] }, queued: [values()] })],
    });
    for (const exerciseKey of ["nope", "c1"]) {
      const state = run(base, { type: "logSet", exerciseKey, values: values(), key: "s1", now: LATER });
      expect(state).toMatchObject({ planned: true, startedAt: null });
    }
  });

  describe("picking a choice in a planned workout", () => {
    const pending = { name: "Cable fly", kind: "weight_reps" as const, main_muscle: "chest" as const, secondary_muscles: [] };
    const plannedChoosing = (queued: SetValues[]): WorkoutState =>
      run(planned(), {
        type: "addFromCapture",
        items: [sessionExercise({ key: "c1", ref: { type: "choosing", pending, candidates: [] }, queued })],
      });
    const lib = exercise({ id: "ex-9", name: "Cable fly" });

    it("choose with queued sets begins the workout at that time so it can finish", () => {
      const state = run(plannedChoosing([values()]), { type: "choose", exerciseKey: "c1", exercise: lib, lastTime: [], now: LATER });
      expect(state).toMatchObject({ planned: false, startedAt: LATER });
      expect(state.exercises.find((e) => e.key === "c1")!.sets).toHaveLength(1);
      expect(canFinish(state)).toBe(true);
    });

    it("notInLibrary with queued sets begins the workout at that time", () => {
      const state = run(plannedChoosing([values()]), { type: "notInLibrary", exerciseKey: "c1", now: LATER });
      expect(state).toMatchObject({ planned: false, startedAt: LATER });
      expect(state.exercises.find((e) => e.key === "c1")!.sets).toHaveLength(1);
      expect(canFinish(state)).toBe(true);
    });

    it("choose and notInLibrary with no queued sets keep it planned", () => {
      const base = plannedChoosing([]);
      const chosen = run(base, { type: "choose", exerciseKey: "c1", exercise: lib, lastTime: [], now: LATER });
      expect(chosen).toMatchObject({ planned: true, startedAt: null });
      expect(chosen.exercises.find((e) => e.key === "c1")!.ref).toEqual({ type: "library", exercise: lib });
      const pend = run(base, { type: "notInLibrary", exerciseKey: "c1", now: LATER });
      expect(pend).toMatchObject({ planned: true, startedAt: null });
    });

    it("choose on an unknown key or a non-choosing exercise keeps it planned", () => {
      const base = plannedChoosing([values()]);
      expect(run(base, { type: "choose", exerciseKey: "nope", exercise: lib, lastTime: [], now: LATER })).toMatchObject({ planned: true, startedAt: null });
      expect(run(base, { type: "choose", exerciseKey: "k1", exercise: lib, lastTime: [], now: LATER })).toMatchObject({ planned: true, startedAt: null });
    });
  });

  it("clear returns emptyWorkout", () => {
    expect(run(planned(), { type: "clear" })).toEqual(emptyWorkout);
    expect(emptyWorkout.planned).toBe(false);
  });

  it("a state stored before planned existed reads as not planned", () => {
    const { planned: _planned, ...old } = run(emptyWorkout, { type: "start", now: NOW });
    const restored = { ...emptyWorkout, ...old };
    expect(restored.planned).toBe(false);
    expect(isPlanned(restored)).toBe(false);
    expect(isRunning(restored)).toBe(true);
  });

  it("an empty workout is neither running nor planned", () => {
    expect(isRunning(emptyWorkout)).toBe(false);
    expect(isPlanned(emptyWorkout)).toBe(false);
    expect(isActive(emptyWorkout)).toBe(false);
  });

  it("an edit-mode workout is neither running nor planned", () => {
    const edit = workoutReducer(emptyWorkout, { type: "openForEdit", state: { ...liveWithBench(), workoutId: "w1" } });
    expect(isRunning(edit)).toBe(false);
    expect(isActive(edit)).toBe(false);
  });
});
