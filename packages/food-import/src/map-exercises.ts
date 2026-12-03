import { normalizeMuscles, type ExerciseKind, type MuscleId } from "@hh/shared";

/** One exercise as it appears in the exercise dataset's JSON. */
export type DatasetExercise = {
  id: string;
  name: string;
  body_part: string;
  equipment: string;
  target: string;
  secondary_muscles: string[];
  instruction_steps: { en: string[] };
};

/** A name containing any of these as a whole word or phrase is timed, not counted in reps. */
export const HOLD_WORDS = ["plank", "hold", "wall sit", "dead hang", "l-sit", "hollow"];

const HOLD_PATTERNS = HOLD_WORDS.map((word) => new RegExp(`(?<![a-z0-9])${word}(?![a-z0-9])`));

/** Hold wins over bodyweight; cardio is decided by the body part. */
export function kindFor(ex: DatasetExercise): ExerciseKind {
  if (ex.body_part.toLowerCase() === "cardio") return "cardio";
  const name = ex.name.toLowerCase();
  if (HOLD_PATTERNS.some((pattern) => pattern.test(name))) return "hold";
  if (ex.equipment.toLowerCase() === "body weight") return "bodyweight";
  return "weight_reps";
}

/** The dataset's target muscle names, lower case. Null means no muscle (cardio). */
export const TARGET_MAP: Record<string, MuscleId | null> = {
  pectorals: "chest",
  delts: "shoulders",
  spine: "lower_back",
  "serratus anterior": "serratus",
  "levator scapulae": "neck",
  "cardiovascular system": null,
  "upper back": "upper_back",
  lats: "lats",
  abductors: "abductors",
  adductors: "adductors",
  abs: "abs",
  biceps: "biceps",
  calves: "calves",
  forearms: "forearms",
  glutes: "glutes",
  hamstrings: "hamstrings",
  quads: "quads",
  traps: "traps",
  triceps: "triceps",
};

/**
 * The dataset's secondary muscle names, lower case. Names not listed here are reported as unknown;
 * the ones with no muscle (ankles, feet, hands) are left out on purpose.
 */
export const SECONDARY_MAP: Record<string, MuscleId> = {
  "hip flexors": "hip_flexors",
  "lower back": "lower_back",
  triceps: "triceps",
  biceps: "biceps",
  shoulders: "shoulders",
  glutes: "glutes",
  hamstrings: "hamstrings",
  quadriceps: "quads",
  calves: "calves",
  forearms: "forearms",
  core: "abs",
  obliques: "obliques",
  "rear deltoids": "rear_delts",
  rhomboids: "rhomboids",
  trapezius: "traps",
  lats: "lats",
  chest: "chest",
  "upper back": "upper_back",
  traps: "traps",
  deltoids: "shoulders",
  brachialis: "brachialis",
  // The dataset uses "back" for both rows and pullovers.
  back: "upper_back",
  "rotator cuff": "rotator_cuff",
  "latissimus dorsi": "latissimus_dorsi",
  "ankle stabilizers": "calves",
  soleus: "soleus",
  wrists: "forearms",
  "upper chest": "upper_chest",
  "wrist flexors": "wrist_flexors",
  "wrist extensors": "wrist_extensors",
  abdominals: "abs",
  sternocleidomastoid: "neck_flexors",
  groin: "adductors",
  "grip muscles": "forearms",
  "lower abs": "lower_abs",
  "inner thighs": "adductors",
  shins: "tibialis_anterior",
};

export class UnknownTargetError extends Error {
  readonly targets: string[];
  constructor(targets: string[]) {
    super(`Unmapped exercise targets: ${targets.join(", ")}`);
    this.name = "UnknownTargetError";
    this.targets = targets;
  }
}

/** The exercise's muscles at group level (or the dataset's own level where it is finer), before any AI refinement. */
export function groupLevelMuscles(ex: DatasetExercise): { main: MuscleId | null; secondary: MuscleId[]; unknownSecondary: string[] } {
  const target = ex.target.trim().toLowerCase();
  if (!Object.hasOwn(TARGET_MAP, target)) throw new UnknownTargetError([ex.target]);

  const mapped: string[] = [];
  const unknownSecondary: string[] = [];
  for (const name of ex.secondary_muscles) {
    const key = name.trim().toLowerCase();
    if (Object.hasOwn(SECONDARY_MAP, key)) mapped.push(SECONDARY_MAP[key]!);
    else if (!unknownSecondary.includes(name)) unknownSecondary.push(name);
  }
  const { main, secondary } = normalizeMuscles(TARGET_MAP[target]!, mapped);
  return { main, secondary, unknownSecondary };
}

/** Muscles the AI assigned to the exercise with dataset id `id`. */
export type AssignedMuscles = { id: string; main: MuscleId | null; secondary: MuscleId[] };

/** The `exercises` insert shape for a library exercise. */
export type ExerciseRow = {
  source: "exercisedb";
  source_ref: string;
  owner_id: null;
  name: string;
  kind: ExerciseKind;
  body_part: string;
  equipment: string;
  main_muscle: MuscleId | null;
  secondary_muscles: MuscleId[];
  muscles_from_ai: boolean;
  instruction_steps: string[];
};

/** `assigned` replaces the group-level muscles when the AI refined them. Cardio rows never carry muscles. */
export function exerciseRow(ex: DatasetExercise, assigned: AssignedMuscles | null): ExerciseRow {
  const kind = kindFor(ex);
  const found = assigned ? normalizeMuscles(assigned.main, assigned.secondary) : groupLevelMuscles(ex);
  const muscles = kind === "cardio" ? { main: null, secondary: [] } : found;
  return {
    source: "exercisedb",
    source_ref: ex.id,
    owner_id: null,
    name: ex.name.trim(),
    kind,
    body_part: ex.body_part,
    equipment: ex.equipment,
    main_muscle: muscles.main,
    secondary_muscles: muscles.secondary,
    muscles_from_ai: assigned !== null,
    instruction_steps: ex.instruction_steps.en,
  };
}
