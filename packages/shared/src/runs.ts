import type { DistanceUnit } from "./workout";

/** Meters in one mile and in one kilometer. */
export const METERS_PER: Record<DistanceUnit, number> = { mi: 1609.344, km: 1000 };

/** The most a run can hold; the database has the same limits. 200 miles, 48 hours. */
export const RUN_LIMITS = { meters: 321_869, seconds: 172_800, note: 500, splits: 400 } as const;

export const RUN_KINDS = ["easy", "long", "workout", "race", "other"] as const;
export type RunKind = (typeof RUN_KINDS)[number];

/** One mile or kilometer of a run, or what was left at its end. */
export type RunSplit = { meters: number; seconds: number };

export type RunValues = {
  /** ISO. */
  started_at: string;
  distance_m: number;
  /** Running time: pauses are left out when the source says so. */
  seconds: number;
  kind: RunKind;
  /** 1 "very easy" to 10 "all out". */
  effort: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  climb_m: number | null;
  indoor: boolean | null;
  splits: RunSplit[];
  /** The unit the splits were made in. Null without splits. */
  split_unit: DistanceUnit | null;
  note: string | null;
};

/** The parts of a run a person can change, which an import must then leave alone. */
export type RunField = Exclude<keyof RunValues, "split_unit">;

export type Run = RunValues & {
  id: string;
  source: "typed" | "health";
  edited: RunField[];
  /** Asked how hard it was, and skipped. */
  effort_skipped: boolean;
  /** The apps the run was imported from, such as "Apple Watch". */
  apps: string[];
};

const hundredths = (value: number): number => Math.round(value * 100) / 100;

/** "42:20", "1:02:05", "0:45" */
export function runTime(seconds: number): string {
  const whole = Math.round(seconds);
  const two = (n: number) => String(n).padStart(2, "0");
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** "5.1 mi" */
export const distanceText = (meters: number, unit: DistanceUnit): string => `${hundredths(meters / METERS_PER[unit])} ${unit}`;

/** "8:18 /mi" */
export const paceText = (meters: number, seconds: number, unit: DistanceUnit): string =>
  `${runTime(seconds / (meters / METERS_PER[unit]))} /${unit}`;

const FEET_PER_METER = 1 / 0.3048;

/** "+85 ft" beside miles, "+26 m" beside kilometers. */
export const climbText = (meters: number, unit: DistanceUnit): string =>
  unit === "mi" ? `+${Math.round(meters * FEET_PER_METER)} ft` : `+${Math.round(meters)} m`;

const SPLIT_NAMES: Record<DistanceUnit, string> = { mi: "Mile", km: "Km" };

/** "Mile 1", "Mile 2", "Last 0.4 mi", each with its time, in the unit they were made in. */
export function splitRows({ splits, split_unit: unit }: Pick<RunValues, "splits" | "split_unit">): { label: string; time: string }[] {
  if (!unit) return [];
  return splits.map(({ meters, seconds }, index) => ({
    label: hundredths(meters / METERS_PER[unit]) >= 1 ? `${SPLIT_NAMES[unit]} ${index + 1}` : `Last ${distanceText(meters, unit)}`,
    time: runTime(seconds),
  }));
}

const KIND_TITLES: Record<RunKind, string> = { easy: "Easy run", long: "Long run", workout: "Hard run", race: "Race", other: "Run" };

/** The name of the planned session it closed, or what kind of run it was. */
export const runTitle = (kind: RunKind, plannedName: string | null): string => plannedName ?? KIND_TITLES[kind];

/** What was typed as meters, to the hundredth, or null when it is not a distance a run can have. */
export function parseDistance(text: string, unit: DistanceUnit): number | null {
  const typed = text.trim().replace(",", ".");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(typed)) return null;
  const meters = hundredths(Number(typed) * METERS_PER[unit]);
  return meters > 0 && meters <= RUN_LIMITS.meters ? meters : null;
}

/** A clock a little ahead of the server's is not a run in the future. */
const FUTURE_MS = 60_000;

/** Why a run cannot be saved, or null when it can. */
export function runProblem({ started_at, distance_m, seconds }: Pick<RunValues, "started_at" | "distance_m" | "seconds">, now: Date): string | null {
  if (!(distance_m > 0)) return "Enter a distance.";
  if (distance_m > RUN_LIMITS.meters) return "A run can't be longer than 200 miles.";
  if (!(seconds > 0)) return "Enter how long it took.";
  if (seconds > RUN_LIMITS.seconds) return "A run can't be longer than 48 hours.";
  if (Date.parse(started_at) > now.getTime() + FUTURE_MS) return "That's in the future.";
  return null;
}
