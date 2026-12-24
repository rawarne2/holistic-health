import type { WorkoutDraft, WorkoutSetDraft } from "./capture";
import { chooseExercise, EXERCISE_CHOICES, type Exercise, type ExerciseCandidate, type ExerciseKind } from "./exercise";
import { muscleLabel, normalizeMuscles, topGroups, type MuscleCounts, type MuscleId } from "./muscles";

export type WeightUnit = "lb" | "kg";
export type DistanceUnit = "mi" | "km";

export const REST_DEFAULT_SECONDS = 120;
export const REST_STEP_SECONDS = 15;

/** A finished workout whose newest set is older than this ends shortly after that set, not now. */
const IDLE_END_MS = 30 * 60 * 1000;
const IDLE_END_PAD_MS = 2 * 60 * 1000;

export type SetValues = {
  reps: number | null;
  weight: number | null;
  weight_unit: WeightUnit;
  seconds: number | null;
  distance: number | null;
  distance_unit: DistanceUnit;
  is_warmup: boolean;
};

export type LoggedSet = SetValues & { key: string; logged_at: string };

/** What the weekly plan asks of an exercise. */
export type PlannedSets = { sets: number; reps_min: number | null; reps_max: number | null };

/** An exercise that is not in the library yet; saving the workout creates it. */
export type PendingExercise = {
  name: string;
  kind: ExerciseKind;
  main_muscle: MuscleId | null;
  secondary_muscles: MuscleId[];
};

export type ExerciseRef =
  | { type: "library"; exercise: Exercise }
  | { type: "pending"; pending: PendingExercise }
  | { type: "choosing"; pending: PendingExercise; candidates: ExerciseCandidate[] };

export type SessionExercise = {
  key: string;
  ref: ExerciseRef;
  sets: LoggedSet[];
  /** Sets from an AI capture, held until the user picks the exercise. */
  queued: SetValues[];
  lastTime: LoggedSet[] | null;
  candidates: ExerciseCandidate[];
  captureId: string | null;
  /** From the weekly plan. A workout stored before plans existed lacks it. */
  plan?: PlannedSets | null;
};

export type WorkoutState = {
  mode: "live" | "edit";
  workoutId: string | null;
  startedAt: string | null;
  endedAt: string | null;
  name: string | null;
  exercises: SessionExercise[];
  /** The rest is over at this ISO time. A timestamp, so it survives the app being closed. */
  rest: { endsAt: string } | null;
  /** Set up but not started: a live workout whose clock starts with `begin` or its first logged set. */
  planned: boolean;
};

export const emptyWorkout: WorkoutState = {
  mode: "live",
  workoutId: null,
  startedAt: null,
  endedAt: null,
  name: null,
  exercises: [],
  rest: null,
  planned: false,
};

export type WorkoutAction =
  | { type: "start"; now: string }
  | { type: "startFrom"; now: string; exercises: { exercise: Exercise; lastTime: LoggedSet[] }[]; newKey: () => string }
  | { type: "plan" }
  | {
      type: "planFrom";
      name?: string | null;
      exercises: { exercise: Exercise; lastTime: LoggedSet[]; plan?: PlannedSets | null }[];
      newKey: () => string;
    }
  | { type: "begin"; now: string }
  | { type: "openForEdit"; state: WorkoutState }
  | { type: "addExercise"; exercise: Exercise; lastTime: LoggedSet[]; key: string }
  | { type: "addFromCapture"; items: SessionExercise[] }
  | { type: "choose"; exerciseKey: string; exercise: Exercise; lastTime: LoggedSet[]; now: string }
  | { type: "notInLibrary"; exerciseKey: string; now: string }
  | { type: "replaceExercise"; exerciseKey: string; exercise: Exercise; lastTime: LoggedSet[] }
  | { type: "logSet"; exerciseKey: string; values: SetValues; key: string; now: string }
  | { type: "editSet"; exerciseKey: string; setKey: string; values: SetValues }
  | { type: "removeSet"; exerciseKey: string; setKey: string }
  | { type: "removeExercise"; exerciseKey: string }
  | { type: "setName"; name: string | null }
  | { type: "setTimes"; startedAt: string | null; endedAt: string | null }
  | { type: "restAdjust"; deltaSeconds: number; now: string }
  | { type: "restSkip" }
  | { type: "clear" }
  | { type: "restore"; state: WorkoutState };

const libraryExercise = (exercise: Exercise, lastTime: LoggedSet[], key: string): SessionExercise => ({
  key,
  ref: { type: "library", exercise },
  sets: [],
  queued: [],
  lastTime,
  candidates: [],
  captureId: null,
});

const plusSeconds = (iso: string, seconds: number): string => new Date(new Date(iso).getTime() + seconds * 1000).toISOString();

const mapExercise = (state: WorkoutState, key: string, fn: (ex: SessionExercise) => SessionExercise): WorkoutState => ({
  ...state,
  exercises: state.exercises.map((ex) => (ex.key === key ? fn(ex) : ex)),
});

/** The exercise's queued sets as logged sets, in order. Keys derive from the exercise key. */
const logQueued = (ex: SessionExercise, now: string): LoggedSet[] => [
  ...ex.sets,
  ...ex.queued.map((values, i): LoggedSet => ({ ...values, key: `${ex.key}-q${ex.sets.length + i}`, logged_at: now })),
];

export function kindOf(ex: SessionExercise): ExerciseKind {
  return ex.ref.type === "library" ? ex.ref.exercise.kind : ex.ref.pending.kind;
}

/** "3 x 8 to 12", "3 x 8", "3 sets", "1 set". Reps are left out for a hold or cardio exercise. */
export function plannedSetsText(plan: PlannedSets, kind: ExerciseKind): string {
  const { sets, reps_min, reps_max } = plan;
  if (kind === "hold" || kind === "cardio" || reps_min === null || reps_max === null) return `${sets} ${sets === 1 ? "set" : "sets"}`;
  return reps_min === reps_max ? `${sets} x ${reps_min}` : `${sets} x ${reps_min} to ${reps_max}`;
}

const positive = (n: number | null): boolean => n !== null && n > 0;

/** Whether `values` is a complete set for this exercise. Never while the exercise is still being chosen. */
export function canLogSet(ex: SessionExercise, values: SetValues): boolean {
  if (ex.ref.type === "choosing") return false;
  switch (kindOf(ex)) {
    case "weight_reps":
      return positive(values.reps) && positive(values.weight);
    case "bodyweight":
      return positive(values.reps);
    case "hold":
    case "cardio":
      return positive(values.seconds);
  }
}

const EMPTY_VALUES: SetValues = {
  reps: null,
  weight: null,
  weight_unit: "lb",
  seconds: null,
  distance: null,
  distance_unit: "mi",
  is_warmup: false,
};

/** The next set's starting values: last time's set at the same position, else the last set logged this session, else empty. */
export function nextSetPrefill(ex: SessionExercise): SetValues {
  const source = ex.lastTime?.[ex.sets.length] ?? ex.sets[ex.sets.length - 1];
  if (!source) return { ...EMPTY_VALUES };
  return {
    reps: source.reps,
    weight: source.weight,
    weight_unit: source.weight_unit,
    seconds: source.seconds,
    distance: source.distance,
    distance_unit: source.distance_unit,
    is_warmup: false,
  };
}

/** A live workout whose clock is running. */
export function isRunning(state: WorkoutState): boolean {
  return state.mode === "live" && state.startedAt !== null;
}

/** A live workout that is set up but not started. A state stored before `planned` existed reads as not planned. */
export function isPlanned(state: WorkoutState): boolean {
  return state.mode === "live" && state.planned === true;
}

/** A live workout that is running or planned: the one workout in progress. */
export function isActive(state: WorkoutState): boolean {
  return isRunning(state) || isPlanned(state);
}

/** Starts a planned workout's clock at `now`. Any other workout is returned unchanged. */
const begin = (state: WorkoutState, now: string): WorkoutState =>
  isPlanned(state) ? { ...state, startedAt: now, planned: false } : state;

/** Resolving a choosing exercise logs its queued sets, so it starts a planned workout. With no queued sets nothing is logged and it stays planned. */
const beginForQueued = (state: WorkoutState, exerciseKey: string, now: string): WorkoutState => {
  const target = state.exercises.find((ex) => ex.key === exerciseKey);
  return target?.ref.type === "choosing" && target.queued.length > 0 ? begin(state, now) : state;
};

/** The earliest `logged_at` among these exercises' sets, or null when there are none. */
const earliestSetTime = (exercises: SessionExercise[]): string | null => {
  const times = exercises.flatMap((ex) => ex.sets.map((set) => set.logged_at));
  if (times.length === 0) return null;
  return times.reduce((a, b) => (new Date(b).getTime() < new Date(a).getTime() ? b : a));
};

export function workoutReducer(state: WorkoutState, action: WorkoutAction): WorkoutState {
  switch (action.type) {
    case "start":
      return { ...emptyWorkout, mode: "live", startedAt: action.now };
    case "startFrom":
      return {
        ...emptyWorkout,
        mode: "live",
        startedAt: action.now,
        exercises: action.exercises.map(({ exercise, lastTime }) => libraryExercise(exercise, lastTime, action.newKey())),
      };
    case "plan":
      return { ...emptyWorkout, mode: "live", planned: true };
    case "planFrom":
      return {
        ...emptyWorkout,
        mode: "live",
        planned: true,
        name: action.name ?? null,
        exercises: action.exercises.map(({ exercise, lastTime, plan }) => ({
          ...libraryExercise(exercise, lastTime, action.newKey()),
          plan: plan ?? null,
        })),
      };
    case "begin":
      return begin(state, action.now);
    case "openForEdit":
      return { ...action.state, mode: "edit", rest: null };
    case "addExercise":
      return { ...state, exercises: [...state.exercises, libraryExercise(action.exercise, action.lastTime, action.key)] };
    case "addFromCapture": {
      // Captured sets are logged sets, so they start a planned workout's clock no later than the first of them.
      const first = earliestSetTime(action.items);
      const started = first === null ? state : begin(state, first);
      return { ...started, exercises: [...started.exercises, ...action.items] };
    }
    case "choose": {
      const started = beginForQueued(state, action.exerciseKey, action.now);
      return mapExercise(started, action.exerciseKey, (ex) =>
        ex.ref.type !== "choosing"
          ? ex
          : { ...ex, ref: { type: "library", exercise: action.exercise }, lastTime: action.lastTime, sets: logQueued(ex, action.now), queued: [] },
      );
    }
    case "notInLibrary": {
      const started = beginForQueued(state, action.exerciseKey, action.now);
      return mapExercise(started, action.exerciseKey, (ex) =>
        ex.ref.type !== "choosing" ? ex : { ...ex, ref: { type: "pending", pending: ex.ref.pending }, sets: logQueued(ex, action.now), queued: [] },
      );
    }
    case "replaceExercise": {
      // Change exercise: a library or pending exercise becomes the picked one, in place, keeping its sets.
      // A choosing exercise is resolved with `choose`, which also logs its queued sets.
      const target = state.exercises.find((ex) => ex.key === action.exerciseKey);
      if (!target || target.ref.type === "choosing") return state;
      return mapExercise(state, action.exerciseKey, (ex) => ({
        ...ex,
        ref: { type: "library", exercise: action.exercise },
        lastTime: action.lastTime,
      }));
    }
    case "logSet": {
      const target = state.exercises.find((ex) => ex.key === action.exerciseKey);
      if (!target || !canLogSet(target, action.values)) return state;
      const next = mapExercise(begin(state, action.now), action.exerciseKey, (ex) => ({
        ...ex,
        sets: [...ex.sets, { ...action.values, key: action.key, logged_at: action.now }],
      }));
      return state.mode === "live" ? { ...next, rest: { endsAt: plusSeconds(action.now, REST_DEFAULT_SECONDS) } } : next;
    }
    case "editSet":
      return mapExercise(state, action.exerciseKey, (ex) => ({
        ...ex,
        sets: ex.sets.map((set) => (set.key === action.setKey ? { ...action.values, key: set.key, logged_at: set.logged_at } : set)),
      }));
    case "removeSet":
      return mapExercise(state, action.exerciseKey, (ex) => ({ ...ex, sets: ex.sets.filter((set) => set.key !== action.setKey) }));
    case "removeExercise":
      return { ...state, exercises: state.exercises.filter((ex) => ex.key !== action.exerciseKey) };
    case "setName":
      return { ...state, name: action.name };
    case "setTimes":
      return { ...state, startedAt: action.startedAt, endedAt: action.endedAt };
    case "restAdjust": {
      const now = new Date(action.now).getTime();
      const current = state.rest ? new Date(state.rest.endsAt).getTime() : now;
      const endsAt = Math.max(now, Math.max(now, current) + action.deltaSeconds * 1000);
      return { ...state, rest: { endsAt: new Date(endsAt).toISOString() } };
    }
    case "restSkip":
      return { ...state, rest: null };
    case "clear":
      return emptyWorkout;
    case "restore":
      return action.state;
  }
}

/** Whole seconds of rest left, or null when there is no rest or it is over. */
export function restSecondsLeft(state: WorkoutState, now: Date): number | null {
  if (!state.rest) return null;
  const left = Math.ceil((new Date(state.rest.endsAt).getTime() - now.getTime()) / 1000);
  return left > 0 ? left : null;
}

const newestSetTime = (state: WorkoutState): number | null => {
  const times = state.exercises.flatMap((ex) => ex.sets.map((set) => new Date(set.logged_at).getTime()));
  return times.length > 0 ? Math.max(...times) : null;
};

/** Now, unless the newest set is over 30 minutes old (the user forgot to finish): then 2 minutes after that set. */
export function finishEndTime(state: WorkoutState, now: Date): Date {
  const newest = newestSetTime(state);
  if (newest === null || now.getTime() - newest <= IDLE_END_MS) return now;
  return new Date(newest + IDLE_END_PAD_MS);
}

/** A planned workout cannot be finished: its clock has not started. */
export function canFinish(state: WorkoutState): boolean {
  if (isPlanned(state)) return false;
  return state.exercises.some((ex) => ex.sets.length > 0) && state.exercises.every((ex) => ex.ref.type !== "choosing");
}

export type SaveWorkoutExercise = {
  exercise_id: string | null;
  new_exercise: PendingExercise | null;
  sets: (SetValues & { logged_at: string })[];
};

const hasSavedSets = (ex: SessionExercise): boolean => ex.sets.length > 0 && ex.ref.type !== "choosing";

/** A pending exercise with its muscles cleaned, so a group and a detailed muscle of that group are never stored together. */
const cleanPending = (pending: PendingExercise): PendingExercise => {
  const { main, secondary } = normalizeMuscles(pending.main_muscle, pending.secondary_muscles);
  return { ...pending, main_muscle: main, secondary_muscles: secondary };
};

/** The exercises to save: those with sets, in order. A library exercise by id; a pending one is created on save, with cleaned muscles. */
export function saveWorkoutPayload(state: WorkoutState): SaveWorkoutExercise[] {
  return state.exercises.filter(hasSavedSets).map((ex) => ({
    exercise_id: ex.ref.type === "library" ? ex.ref.exercise.id : null,
    new_exercise: ex.ref.type === "pending" ? cleanPending(ex.ref.pending) : null,
    sets: ex.sets.map(({ key: _key, ...rest }) => rest),
  }));
}

/** One exercise of a saved workout, as recorded on the capture it came from. */
export type SavedWorkoutExercise = {
  exercise_id: string;
  name: string;
  sets: (SetValues & { logged_at: string })[];
};

/**
 * Each capture's own exercises in a saved workout, for `captures.saved`. `saved` is the workout's exercises in
 * order, which line up with the session exercises that `saveWorkoutPayload` sends; if the counts differ they
 * cannot be told apart, so nothing is returned. Exercises from no capture are left out.
 */
export function savedWorkoutByCapture(
  exercises: SessionExercise[],
  saved: SavedWorkoutExercise[],
): { captureId: string; exercises: SavedWorkoutExercise[] }[] {
  const sent = exercises.filter(hasSavedSets);
  if (sent.length !== saved.length) return [];
  const groups = new Map<string, SavedWorkoutExercise[]>();
  sent.forEach((ex, index) => {
    if (ex.captureId === null) return;
    groups.set(ex.captureId, [...(groups.get(ex.captureId) ?? []), saved[index]!]);
  });
  return [...groups].map(([captureId, list]) => ({ captureId, exercises: list }));
}

/** The workout's name, else its two most-trained groups ("Chest & triceps"), else "Workout". */
export function workoutDisplayName(name: string | null, counts: MuscleCounts): string {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  const [first, second] = topGroups(counts, 2).map(muscleLabel);
  if (!first) return "Workout";
  return second ? `${first} & ${second.toLowerCase()}` : first;
}

const setValuesFromDraft = (set: WorkoutSetDraft): SetValues => ({
  reps: set.reps,
  weight: set.weight,
  weight_unit: set.weight_unit,
  seconds: set.duration_seconds,
  distance: set.distance,
  distance_unit: set.distance_unit,
  is_warmup: set.is_warmup,
});

/**
 * The exercises of an AI workout capture, ready for the `addFromCapture` action. `matches[i]` are the library
 * candidates for `draft.exercises[i]`. A clear winner becomes a library exercise and a non-match a pending one,
 * both with the draft's sets logged at `now`; candidates with no winner leave the choice to the user, with the
 * sets queued until they pick. Every exercise keeps all its candidates for Change exercise.
 */
export function sessionFromCapture(
  draft: WorkoutDraft,
  matches: ExerciseCandidate[][],
  captureId: string | null,
  newKey: () => string,
  now: Date,
): SessionExercise[] {
  const loggedAt = now.toISOString();
  return draft.exercises.map((exercise, index) => {
    const candidates = matches[index] ?? [];
    const key = newKey();
    const values = exercise.sets.map(setValuesFromDraft);
    const logged = values.map((set, i): LoggedSet => ({ ...set, key: `${key}-s${i}`, logged_at: loggedAt }));
    const muscles = normalizeMuscles(exercise.main_muscle, exercise.secondary_muscles);
    const pending: PendingExercise = {
      name: exercise.name,
      kind: exercise.kind,
      main_muscle: muscles.main,
      secondary_muscles: muscles.secondary,
    };
    const base = { key, lastTime: null, candidates, captureId };
    const winner = chooseExercise(candidates);
    if (winner) return { ...base, ref: { type: "library", exercise: winner }, sets: logged, queued: [] };
    if (candidates.length > 0) {
      return { ...base, ref: { type: "choosing", pending, candidates: candidates.slice(0, EXERCISE_CHOICES) }, sets: [], queued: values };
    }
    return { ...base, ref: { type: "pending", pending }, sets: logged, queued: [] };
  });
}
