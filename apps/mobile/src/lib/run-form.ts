import {
  distanceText,
  METERS_PER,
  parseDistance,
  runProblem,
  type DistanceUnit,
  type PlanSession,
  type Run,
  type RunField,
  type RunKind,
  type RunValues,
} from '@hh/shared';

import { atClockTime, dayRange, isSameDay } from '@/lib/day';

/** A run as it is typed. */
export type RunForm = {
  distance: string;
  hours: string;
  minutes: string;
  seconds: string;
  /** Null while the start follows the run's length: the run has just ended. */
  startedAt: Date | null;
  kind: RunKind;
  effort: number | null;
  avgHr: string;
  maxHr: string;
  /** In feet beside miles, in meters beside kilometers. */
  climb: string;
  note: string;
};

const METERS_PER_CLIMB: Record<DistanceUnit, number> = { mi: 0.3048, km: 1 };
/** The database's limits. */
const HEART_RATE = { least: 30, most: 250 };
const MOST_CLIMB_M = 20_000;

/** What a new run is unless it is changed. */
const USUAL_KIND: RunKind = 'easy';

/** "5.1", without the unit. */
const distanceNumber = (meters: number, unit: DistanceUnit): string => distanceText(meters, unit).replace(` ${unit}`, '');
const numberText = (value: number | null): string => (value === null ? '' : String(Math.round(value)));

/** The kind a new run has until it is changed: the planned run's, when the plan says. */
export const offeredKind = (planned: PlanSession | null): RunKind => planned?.extras?.run_kind ?? USUAL_KIND;

/** An empty form, with the distance, the kind and the minutes of the run it is for, as far as they are planned. */
export function emptyRunForm(planned: PlanSession | null, unit: DistanceUnit): RunForm {
  const minutes = planned?.extras?.minutes ?? null;
  return {
    distance: planned?.distance ? distanceNumber(planned.distance * METERS_PER[planned.distance_unit], unit) : '',
    hours: '',
    minutes: minutes === null ? '' : String(minutes),
    seconds: '',
    startedAt: null,
    kind: offeredKind(planned),
    effort: null,
    avgHr: '',
    maxHr: '',
    climb: '',
    note: '',
  };
}

export function formFromRun(run: Run, unit: DistanceUnit): RunForm {
  const hours = Math.floor(run.seconds / 3600);
  return {
    distance: distanceNumber(run.distance_m, unit),
    hours: hours > 0 ? String(hours) : '',
    minutes: String(Math.floor(run.seconds / 60) % 60),
    seconds: String(run.seconds % 60),
    startedAt: new Date(run.started_at),
    kind: run.kind,
    effort: run.effort,
    avgHr: numberText(run.avg_hr),
    maxHr: numberText(run.max_hr),
    climb: numberText(run.climb_m === null ? null : run.climb_m / METERS_PER_CLIMB[unit]),
    note: run.note ?? '',
  };
}

const lengthOf = ({ hours, minutes, seconds }: RunForm): number =>
  (Number(hours) || 0) * 3600 + (Number(minutes) || 0) * 60 + (Number(seconds) || 0);

/**
 * When the run started: as picked, or its own length before now. On a past `day` that is before the same clock time,
 * and not before the day began.
 */
export function startOf(form: RunForm, day: Date | null, now: Date): Date {
  if (form.startedAt) return form.startedAt;
  const length = lengthOf(form) * 1000;
  if (!day || isSameDay(day, now)) return new Date(now.getTime() - length);
  return new Date(Math.max(atClockTime(day, now).getTime() - length, Date.parse(dayRange(day).start)));
}

/** A whole number, null when the field is empty, or "bad" outside the limits. */
function readWhole(text: string, least: number, most: number): number | null | 'bad' {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isInteger(value) && value >= least && value <= most ? value : 'bad';
}

/** In the order they are saved. */
const FIELDS: readonly RunField[] = [
  'started_at',
  'distance_m',
  'seconds',
  'kind',
  'effort',
  'avg_hr',
  'max_hr',
  'climb_m',
  'indoor',
  'splits',
  'note',
];

/** The values that differ from `before`, so that saving an edit leaves alone what changed elsewhere meanwhile. */
export function changedValues(before: RunValues, values: RunValues): Partial<RunValues> {
  const keys = [...FIELDS, 'split_unit'] as const;
  return Object.fromEntries(
    keys.filter((key) => JSON.stringify(values[key]) !== JSON.stringify(before[key])).map((key) => [key, values[key]]),
  );
}

type Read = { ok: true; values: RunValues; edited: RunField[] } | { ok: false; problem: string };

/**
 * The run a form describes, and which of its values were typed or changed by hand: an import leaves those alone.
 * `offered` is the kind the form opened with; `before` is the run being edited. A field whose text did not change keeps its value, which the text may only round.
 */
export function readRunForm(form: RunForm, unit: DistanceUnit, before: Run | null, day: Date | null, now: Date, offered: RunKind = USUAL_KIND): Read {
  const shown = before && formFromRun(before, unit);
  const same = (...fields: (keyof RunForm)[]): boolean => shown !== null && fields.every((field) => form[field] === shown[field]);
  const bad = (problem: string): Read => ({ ok: false, problem });

  const distance_m = before && same('distance') ? before.distance_m : parseDistance(form.distance, unit);
  // More than nothing and still not a distance: too far.
  if (distance_m === null) return bad(Number(form.distance.replace(',', '.')) > 1 ? "A run can't be longer than 200 miles." : 'Enter a distance.');
  const seconds = before && same('hours', 'minutes', 'seconds') ? before.seconds : lengthOf(form);

  const avg_hr = readWhole(form.avgHr, HEART_RATE.least, HEART_RATE.most);
  const max_hr = readWhole(form.maxHr, HEART_RATE.least, HEART_RATE.most);
  if (avg_hr === 'bad' || max_hr === 'bad') return bad(`Heart rate should be between ${HEART_RATE.least} and ${HEART_RATE.most}.`);
  const climb = readWhole(form.climb, 0, Math.floor(MOST_CLIMB_M / METERS_PER_CLIMB[unit]));
  const heartChanged = !same('avgHr', 'maxHr');
  if (heartChanged && avg_hr !== null && max_hr !== null && max_hr < avg_hr) return bad("The highest heart rate can't be below the average.");
  if (climb === 'bad') return bad('Check the climb.');

  const startChanged = !before ? form.startedAt !== null : form.startedAt?.getTime() !== Date.parse(before.started_at);
  const values: RunValues = {
    started_at: before && !startChanged ? before.started_at : startOf(form, day, now).toISOString(),
    distance_m,
    seconds,
    kind: form.kind,
    effort: form.effort,
    avg_hr,
    max_hr,
    climb_m: before && same('climb') ? before.climb_m : climb === null ? null : Math.round(climb * METERS_PER_CLIMB[unit] * 10) / 10,
    indoor: before?.indoor ?? null,
    splits: before?.splits ?? [],
    split_unit: before?.split_unit ?? null,
    note: form.note.trim() || null,
  };
  const problem = runProblem(values, now);
  if (problem) return bad(problem);

  // Splits belong to the distance and time they were measured with.
  if (before && (values.distance_m !== before.distance_m || values.seconds !== before.seconds)) {
    values.splits = [];
    values.split_unit = null;
  }
  const changed: Partial<Record<RunField, boolean>> = before
    ? {
        started_at: startChanged,
        distance_m: values.distance_m !== before.distance_m,
        seconds: values.seconds !== before.seconds,
        kind: values.kind !== before.kind,
        effort: values.effort !== before.effort,
        avg_hr: values.avg_hr !== before.avg_hr,
        max_hr: values.max_hr !== before.max_hr,
        climb_m: values.climb_m !== before.climb_m,
        note: values.note !== before.note,
      }
    : {
        started_at: startChanged,
        distance_m: true,
        seconds: true,
        kind: values.kind !== offered,
        effort: values.effort !== null,
        avg_hr: avg_hr !== null,
        max_hr: max_hr !== null,
        climb_m: climb !== null,
        note: values.note !== null,
      };
  return { ok: true, values, edited: FIELDS.filter((field) => changed[field] || before?.edited.includes(field)) };
}
