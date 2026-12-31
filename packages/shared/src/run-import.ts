/**
 * Runs from Apple Health: their splits and climb, and which saved run a copy belongs to. The same run can arrive
 * more than once: typed, from the Watch, and from Strava. A route is only read here, to work out numbers.
 */
import { METERS_PER, type Run, type RunField, type RunSplit, type RunValues } from "./runs";
import type { DistanceUnit } from "./workout";

/** Times are epoch milliseconds. */
export type DistanceSample = { start: number; end: number; meters: number };
export type Pause = { start: number; end: number };
export type RoutePoint = { at: number; latitude: number; longitude: number; altitude: number };

/** One run as Apple Health has it. */
export type HealthCopy = Omit<RunValues, "kind" | "effort" | "note"> & { health_id: string; app: string };

const EARTH_M = 6_371_000;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;

/** The distance between two points over the ground (haversine). */
function metersBetween(a: RoutePoint, b: RoutePoint): number {
  const [latA, latB] = [radians(a.latitude), radians(b.latitude)];
  const h =
    Math.sin((latB - latA) / 2) ** 2 + Math.cos(latA) * Math.cos(latB) * Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

const inTimeOrder = (points: RoutePoint[]): RoutePoint[] => [...points].sort((a, b) => a.at - b.at);

/** A route as distance samples, for a run that came without them. */
export function samplesFromRoute(points: RoutePoint[]): DistanceSample[] {
  const ordered = inTimeOrder(points);
  return ordered.slice(1).map((point, i) => ({ start: ordered[i]!.at, end: point.at, meters: metersBetween(ordered[i]!, point) }));
}

/** Fewer points than this say nothing about hills. */
const CLIMB_POINTS = 10;
/** GPS altitude wanders by this much on flat ground. */
const NOISE_M = 3;

/** Meters climbed, or null when the route is too short to tell. */
export function climbFromRoute(points: RoutePoint[]): number | null {
  if (points.length < CLIMB_POINTS) return null;
  const altitudes = inTimeOrder(points).map((point) => point.altitude);
  let climbed = 0;
  let climbing = false;
  /** The top of the climb under way, or the lowest point since the last one. */
  let turn = altitudes[0]!;
  for (const altitude of altitudes) {
    if (climbing ? altitude > turn : altitude - turn > NOISE_M) {
      climbed += altitude - turn;
      climbing = true;
      turn = altitude;
    } else if (climbing ? turn - altitude > NOISE_M : altitude < turn) {
      climbing = false;
      turn = altitude;
    }
  }
  return Math.round(climbed * 10) / 10;
}

/** Overlapping pauses joined, in time order, so none is taken off twice. */
function joined(pauses: Pause[]): Pause[] {
  const result: Pause[] = [];
  for (const pause of [...pauses].sort((a, b) => a.start - b.start)) {
    const last = result.at(-1);
    if (last && pause.start <= last.end) last.end = Math.max(last.end, pause.end);
    else result.push({ ...pause });
  }
  return result;
}

/** The samples may add up to this much more or less than the run. */
const MOST_OFF = 0.05;
/** A last split shorter than this share of a unit is only rounding. */
const LEAST_LAST = 0.01;

/** The time of each mile or kilometer, or none when the samples do not cover the run: never a wrong one. */
export function splitsFrom(samples: DistanceSample[], pauses: Pause[], total: number, unit: DistanceUnit): RunSplit[] {
  const ordered = samples.filter((sample) => sample.meters > 0).sort((a, b) => a.start - b.start);
  const covered = ordered.reduce((sum, sample) => sum + sample.meters, 0);
  if (ordered.length === 0 || Math.abs(covered - total) > total * MOST_OFF) return [];

  const stops = joined(pauses);
  const begin = ordered[0]!.start;
  /** Milliseconds run by `time`, pauses left out. */
  const ranBy = (time: number): number =>
    time - begin - stops.reduce((sum, { start, end }) => sum + Math.max(0, Math.min(end, time) - Math.max(start, begin)), 0);

  const size = METERS_PER[unit];
  /** When each full unit was reached, and the end when enough is left over. */
  const marks: { meters: number; ran: number }[] = [];
  let meters = 0;
  for (const sample of ordered) {
    const [from, to] = [ranBy(sample.start), ranBy(sample.end)];
    // A hair short of a full unit is full: the sums are not exact.
    for (let next = (marks.length + 1) * size; next <= meters + sample.meters + 0.001; next += size) {
      marks.push({ meters: size, ran: from + (to - from) * Math.min(1, (next - meters) / sample.meters) });
    }
    meters += sample.meters;
  }
  const left = meters - marks.length * size;
  if (left >= size * LEAST_LAST) marks.push({ meters: left, ran: ranBy(Math.max(...ordered.map((sample) => sample.end))) });

  const splits = marks.map(({ meters: length, ran }, i) => ({
    meters: Math.round(length * 100) / 100,
    seconds: Math.round((ran - (marks[i - 1]?.ran ?? 0)) / 1000),
  }));
  // Samples that overlap or have no length can put a mark before the one ahead of it.
  return splits.every((split) => split.seconds > 0) ? splits : [];
}

type Timed = Pick<RunValues, "started_at" | "seconds">;
const startOf = (run: Timed): number => Date.parse(run.started_at);
const endOf = (run: Timed): number => startOf(run) + run.seconds * 1000;

function overlaps(a: Timed, b: Timed): boolean {
  const shared = Math.min(endOf(a), endOf(b)) - Math.max(startOf(a), startOf(b));
  return shared >= (Math.min(a.seconds, b.seconds) * 1000) / 2;
}

/** How far off a typed start or end may be, and a typed distance. */
const TYPED_MS = 60 * 60_000;
const TYPED_SHARE = 0.15;

/** A typed run that has no copy yet, close enough in time and distance to be this one. */
function looksTyped(copy: HealthCopy, run: Run): boolean {
  if (run.source !== "typed" || run.apps.length > 0) return false;
  const apart = Math.min(Math.abs(startOf(copy) - startOf(run)), Math.abs(endOf(copy) - endOf(run)));
  const longer = Math.max(copy.distance_m, run.distance_m);
  return apart <= TYPED_MS && Math.abs(copy.distance_m - run.distance_m) <= longer * TYPED_SHARE;
}

/** The saved run this copy is, or null when it is a new one. */
export function findSameRun(copy: HealthCopy, saved: Run[]): Run | null {
  const nearestFirst = [...saved].sort((a, b) => Math.abs(startOf(a) - startOf(copy)) - Math.abs(startOf(b) - startOf(copy)));
  return nearestFirst.find((run) => overlaps(copy, run)) ?? nearestFirst.find((run) => looksTyped(copy, run)) ?? null;
}

/** Splits are shown beside a distance at most this far from the one they were measured over. */
const SPLITS_SHARE = 0.02;

const details = (run: Pick<RunValues, "splits" | "climb_m" | "avg_hr">): number =>
  [run.splits.length > 0, run.climb_m !== null, run.avg_hr !== null].filter(Boolean).length;

/**
 * What to save when `copy` joins `run`. Distance, time, splits and climb come from one of the two, so they agree;
 * what a person typed or changed always stays.
 */
export function mergeCopy(run: Run, copy: HealthCopy): RunValues {
  const kept: RunValues = {
    started_at: run.started_at,
    distance_m: run.distance_m,
    seconds: run.seconds,
    kind: run.kind,
    effort: run.effort,
    avg_hr: run.avg_hr,
    max_hr: run.max_hr,
    climb_m: run.climb_m,
    indoor: run.indoor,
    splits: run.splits,
    split_unit: run.split_unit,
    note: run.note,
  };
  const edited = (field: RunField): boolean => run.edited.includes(field);
  const merged: RunValues = {
    ...kept,
    avg_hr: kept.avg_hr ?? (edited("avg_hr") ? null : copy.avg_hr),
    max_hr: kept.max_hr ?? (edited("max_hr") ? null : copy.max_hr),
  };
  const firstCopy = run.source === "typed" && run.apps.length === 0;
  if (!firstCopy && details(copy) <= details(run)) return merged;

  if (!edited("started_at")) merged.started_at = copy.started_at;
  if (!edited("distance_m")) merged.distance_m = copy.distance_m;
  if (!edited("seconds")) merged.seconds = copy.seconds;
  if (!edited("climb_m")) merged.climb_m = copy.climb_m;
  if (!edited("indoor")) merged.indoor = copy.indoor;
  if (!edited("splits")) {
    const fits = Math.abs(merged.distance_m - copy.distance_m) <= copy.distance_m * SPLITS_SHARE;
    merged.splits = fits ? copy.splits : [];
    merged.split_unit = fits ? copy.split_unit : null;
  }
  return merged;
}

/** A copy with nothing saved to join. */
export function newRunFrom({ health_id: _id, app: _app, ...numbers }: HealthCopy): RunValues {
  return { ...numbers, kind: "easy", effort: null, note: null };
}
