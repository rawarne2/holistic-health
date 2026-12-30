import type { Exercise, ExerciseKind } from "./exercise";
import type { SetValues } from "./workout";

const KG_PER_LB = 0.45359237;
const KM_PER_MI = 1.609344;

export type RecordWorkout = { started_at: string; exercises: { exercise: Exercise; sets: SetValues[] }[] };

/** The best set of one exercise. `at` is when it was first done, `last` when the exercise was last trained. */
export type BestSet = { exercise: Exercise; best: SetValues; at: string; last: string };

const inKg = (set: SetValues): number => (set.weight ?? 0) * (set.weight_unit === "lb" ? KG_PER_LB : 1);
const inKm = (set: SetValues): number => (set.distance ?? 0) * (set.distance_unit === "mi" ? KM_PER_MI : 1);

/** What makes a set better, most important first, or null when it holds nothing to compare. */
function rank(kind: ExerciseKind, set: SetValues): number[] | null {
  if (set.is_warmup) return null;
  if (kind === "hold") return set.seconds ? [set.seconds] : null;
  if (kind === "cardio") {
    // Farther first; the same distance in less time next. Without a distance, the longest.
    if (set.distance) return [inKm(set), set.seconds ? -set.seconds : -Infinity];
    return set.seconds ? [0, set.seconds] : null;
  }
  if (!set.reps || (kind === "weight_reps" && !set.weight)) return null;
  return [inKg(set), set.reps];
}

function isBetter(a: number[], b: number[]): boolean {
  const i = a.findIndex((value, at) => value !== b[at]);
  return i >= 0 && a[i]! > b[i]!;
}

/** The best set of each exercise, most recently trained first. An equal set later does not move the day. */
export function bestSets(workouts: RecordWorkout[]): BestSet[] {
  const found = new Map<string, BestSet & { rank: number[] }>();
  const inOrder = [...workouts].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  for (const { started_at, exercises } of inOrder) {
    for (const { exercise, sets } of exercises) {
      for (const set of sets) {
        const its = rank(exercise.kind, set);
        if (!its) continue;
        const known = found.get(exercise.id);
        if (!known || isBetter(its, known.rank)) found.set(exercise.id, { exercise, best: set, at: started_at, last: started_at, rank: its });
        else known.last = started_at;
      }
    }
  }
  return [...found.values()]
    .sort((a, b) => Date.parse(b.last) - Date.parse(a.last))
    .map(({ exercise, best, at, last }) => ({ exercise, best, at, last }));
}

/** "45 sec", "1:30", "1:02:05" */
function clock(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  const two = (n: number) => String(n).padStart(2, "0");
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.round(seconds % 60)];
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** A best set, ready to read: "155 lb × 6", "15 reps", "3 mi in 30:30". */
export function recordText(kind: ExerciseKind, set: SetValues): string {
  if (kind === "hold") return clock(set.seconds ?? 0);
  if (kind === "cardio") {
    const far = set.distance ? `${set.distance} ${set.distance_unit}` : null;
    const time = set.seconds ? clock(set.seconds) : null;
    return far && time ? `${far} in ${time}` : (far ?? time ?? "");
  }
  if (set.weight) return `${kind === "bodyweight" ? "+" : ""}${set.weight} ${set.weight_unit} × ${set.reps}`;
  return `${set.reps} ${set.reps === 1 ? "rep" : "reps"}`;
}
