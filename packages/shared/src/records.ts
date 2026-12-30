import { lineChart, TIME_STEPS, type LineChart } from "./chart";
import type { Exercise, ExerciseKind } from "./exercise";
import type { DistanceUnit, SetValues, WeightUnit } from "./workout";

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

/** The best of one exercise's sets, or null when none has anything to compare. The first of equal ones. */
export function bestSetOf(kind: ExerciseKind, sets: readonly SetValues[]): SetValues | null {
  let best: { set: SetValues; rank: number[] } | null = null;
  for (const set of sets) {
    const its = rank(kind, set);
    if (its && (!best || isBetter(its, best.rank))) best = { set, rank: its };
  }
  return best?.set ?? null;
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
export function clockText(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  const two = (n: number) => String(n).padStart(2, "0");
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.round(seconds % 60)];
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** A set, ready to read: "155 lb × 6", "15 reps", "3 mi in 30:30". What was not logged is left out, up to "". */
export function recordText(kind: ExerciseKind, set: SetValues): string {
  const time = set.seconds ? clockText(set.seconds) : "";
  if (kind === "hold") return time;
  if (kind === "cardio") {
    const far = set.distance ? `${set.distance} ${set.distance_unit}` : "";
    return far && time ? `${far} in ${time}` : far || time;
  }
  const weight = set.weight ? `${kind === "bodyweight" ? "+" : ""}${set.weight} ${set.weight_unit}` : "";
  if (weight) return set.reps ? `${weight} × ${set.reps}` : weight;
  return set.reps ? `${set.reps} ${set.reps === 1 ? "rep" : "reps"}` : "";
}

/** The sets of one exercise in one workout. `day` is the local day the workout started, "YYYY-MM-DD". */
export type ExerciseWorkout = { id: string; day: string; started_at: string; sets: SetValues[] };

/** The best set over all of these workouts, and when it was first done: the same one as `bestSets` has. */
export function bestOver(kind: ExerciseKind, workouts: readonly ExerciseWorkout[]): { best: SetValues; at: string } | null {
  const each = [...workouts]
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))
    .flatMap(({ started_at, sets }) => {
      const best = bestSetOf(kind, sets);
      return best ? [{ best, at: started_at }] : [];
    });
  const best = bestSetOf(kind, each.map((one) => one.best));
  return each.find((one) => one.best === best) ?? null;
}

export type TrendMeasure = "weight" | "reps" | "seconds" | "distance";

/** One number for each workout with an exercise, to see over time. */
export type ExerciseTrend = {
  measure: TrendMeasure;
  /** Of a weight or a distance: the unit used last. */
  unit: WeightUnit | DistanceUnit | null;
  /** What the numbers do not show: weight added to a bodyweight exercise, or workouts logged without a distance. */
  note: "added_weight" | "no_distance" | null;
  /** Oldest first. */
  points: { day: string; value: number }[];
};

const roundTo = (value: number, decimals: number): number => Math.round(value * 10 ** decimals) / 10 ** decimals;

/**
 * The heaviest weight, most reps, longest hold or farthest distance of each workout, or null when there is none. It is
 * always something that was done: reps are not turned into an estimated best, so a light day with many reps is lower.
 */
export function exerciseTrend(kind: ExerciseKind, workouts: readonly ExerciseWorkout[]): ExerciseTrend | null {
  const inOrder = [...workouts]
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))
    .map(({ day, sets }) => ({ day, sets: sets.filter((set) => rank(kind, set) !== null) }))
    .filter(({ sets }) => sets.length > 0);
  if (inOrder.length === 0) return null;

  /** The highest value of each workout that has one. */
  const highest = (valueOf: (set: SetValues) => number | null) =>
    inOrder.flatMap(({ day, sets }) => {
      const values = sets.flatMap((set) => valueOf(set) || []);
      return values.length > 0 ? [{ day, value: Math.max(...values) }] : [];
    });
  const all = inOrder.flatMap(({ sets }) => sets);

  if (kind === "weight_reps") {
    const unit = all.at(-1)!.weight_unit;
    const inUnit = (set: SetValues) => (set.weight_unit === unit ? set.weight : roundTo(inKg(set) / (unit === "lb" ? KG_PER_LB : 1), 1));
    return { measure: "weight", unit, note: null, points: highest(inUnit) };
  }
  if (kind === "bodyweight") {
    return { measure: "reps", unit: null, note: all.some((set) => set.weight) ? "added_weight" : null, points: highest((set) => set.reps) };
  }
  const unit = kind === "cardio" ? all.filter((set) => set.distance).at(-1)?.distance_unit : undefined;
  if (!unit) return { measure: "seconds", unit: null, note: null, points: highest((set) => set.seconds) };
  const inUnit = (set: SetValues) => (set.distance_unit === unit ? set.distance : roundTo(inKm(set) / (unit === "mi" ? KM_PER_MI : 1), 2));
  const points = highest(inUnit);
  return { measure: "distance", unit, note: points.length < inOrder.length ? "no_distance" : null, points };
}

/** At least this much from top to bottom, so a small step up or down looks small. */
const LEAST_SPAN: Record<TrendMeasure, number> = { weight: 20, reps: 4, seconds: 20, distance: 1 };
/** Days between workouts before the line is marked as crossing a gap. */
const GAP_DAYS = 28;

/** The last year of a trend, ready to draw. */
export function exerciseChart({ measure, unit, points }: ExerciseTrend, today: string): LineChart | null {
  return lineChart(points, today, {
    leastSpan: unit === "kg" ? LEAST_SPAN.weight / 2 : LEAST_SPAN[measure],
    gapDays: GAP_DAYS,
    steps: measure === "seconds" ? TIME_STEPS : undefined,
  });
}
