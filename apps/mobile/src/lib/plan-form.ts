import {
  currentWeek,
  NO_EXTRAS,
  PLAN_LIMITS,
  RACE_PLAN_LIMITS,
  planFromWorkout,
  racePlanOn,
  sessionsForDay,
  weekdayOf,
  type DistanceUnit,
  type Exercise,
  type PlanExercise,
  type PlanSession,
  type RunKind,
  type SessionExtras,
  type SessionKind,
  type SetValues,
  type TrainingPlan,
} from '@hh/shared';

import { displayName } from '@/lib/exercise-name';
import type { Units } from '@/lib/targets';

/** An exercise in the form: its set count, and its reps as typed. */
export type PlanExerciseForm = {
  /** Tells the rows of one session apart: the same exercise can be in it twice. */
  id: number;
  exercise: Exercise;
  sets: number;
  repsFrom: string;
  repsTo: string;
};

/** What only a dated plan's session has, as typed. `kept` is what the form does not show and saves as it was. */
export type ExtrasForm = {
  runKind: RunKind | null;
  minutes: string;
  effortFrom: string;
  effortTo: string;
  steps: string;
  note: string;
  startTime: string;
  kept: Pick<SessionExtras, 'reason' | 'lighter'>;
};

/** A session in the form. The name and distance are as typed. */
export type SessionForm = {
  /** Stays when the session is edited, so a one-off move or skip still finds it. */
  key: string;
  kind: SessionKind;
  name: string;
  distance: string;
  distanceUnit: DistanceUnit;
  exercises: PlanExerciseForm[];
  /** Only in a dated plan. */
  extras?: ExtrasForm;
};

/** One day of the plan being edited: its sessions, in order. */
export type PlanDayForm = SessionForm[];

/** Monday first, as the plan counts them. */
export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

const NEW_EXERCISE_SETS = 3;

const shown = (value: number | null): string => (value === null ? '' : String(value));

const exerciseForm = ({ exercise, sets, reps_min, reps_max }: PlanExercise, id: number): PlanExerciseForm => ({
  id,
  exercise,
  sets,
  repsFrom: shown(reps_min),
  repsTo: shown(reps_max),
});

const extrasForm = ({ run_kind, minutes, effort_low, effort_high, steps, note, start_time, reason, lighter }: SessionExtras): ExtrasForm => ({
  runKind: run_kind,
  minutes: shown(minutes),
  effortFrom: shown(effort_low),
  effortTo: shown(effort_high),
  steps: steps ?? '',
  note: note ?? '',
  startTime: start_time === null ? '' : clockTime(start_time),
  kept: { reason, lighter },
});

/** "06:30" as "6:30 AM". */
export function clockTime(time: string): string {
  const [hours, minutes] = time.split(':').map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

/** The form for a day. `dated` is for a day of a dated plan, whose sessions hold more. */
export function formFromSessions(sessions: PlanSession[], dated = false): PlanDayForm {
  return sessions.map(({ key, kind, name, distance, distance_unit, exercises, extras }) => ({
    key,
    kind,
    name,
    distance: shown(distance),
    distanceUnit: distance_unit,
    exercises: exercises.map(exerciseForm),
    ...(dated ? { extras: extrasForm(extras ?? NO_EXTRAS) } : {}),
  }));
}

export function newSession(kind: SessionKind, key: string, units: Units, dated = false): SessionForm {
  const extras = dated ? { extras: extrasForm(NO_EXTRAS) } : {};
  return { key, kind, name: '', distance: '', distanceUnit: units === 'imperial' ? 'mi' : 'km', exercises: [], ...extras };
}

/** The session with `exercise` at the end, or as it was when it already has the most a session takes. */
export function addExercise(session: SessionForm, exercise: Exercise): SessionForm {
  const { exercises } = session;
  if (exercises.length >= PLAN_LIMITS.exercises) return session;
  const id = Math.max(-1, ...exercises.map((e) => e.id)) + 1;
  const added = { id, exercise, sets: NEW_EXERCISE_SETS, repsFrom: '', repsTo: '' };
  return { ...session, exercises: [...exercises, added] };
}

/** The session with a logged workout's exercises, and its name when none is typed. */
export function fillFromWorkout(
  session: SessionForm,
  name: string,
  logged: { exercise: Exercise; sets: SetValues[] }[],
): SessionForm {
  return {
    ...session,
    name: session.name.trim() === '' ? name.slice(0, PLAN_LIMITS.name) : session.name,
    exercises: planFromWorkout(logged).map(exerciseForm),
  };
}

/** Whether an exercise is planned by reps. Holds and cardio have sets only. */
export const hasReps = ({ kind }: Exercise): boolean => kind === 'weight_reps' || kind === 'bodyweight';

/** What a blank name is saved as. An activity has to be named. */
export const DEFAULT_NAMES: Record<Exclude<SessionKind, 'activity'>, string> = {
  workout: 'Workout',
  run: 'Run',
  rest: 'Rest day',
};

/** The day's sessions as typed, or the first reason they cannot be saved. */
export function readPlanDay(form: PlanDayForm): { sessions: PlanSession[] } | { problem: string } {
  const sessions: PlanSession[] = [];
  for (const { key, kind, name: typedName, distance: typedDistance, distanceUnit, exercises: typed, extras: typedExtras } of form) {
    const name = typedName.trim() || (kind === 'activity' ? '' : DEFAULT_NAMES[kind]);
    if (name === '') return { problem: 'Name the activity.' };

    const distance = kind === 'run' ? readDistance(typedDistance) : null;
    if (distance === 'unreadable') return { problem: 'Check the distance.' };

    const exercises: PlanExercise[] = [];
    for (const { exercise, sets, repsFrom, repsTo } of typed) {
      const reps = hasReps(exercise) ? readReps(repsFrom, repsTo) : NO_REPS;
      if (reps === 'unreadable') return { problem: `Check the reps for ${displayName(exercise.name)}.` };
      exercises.push({ exercise, sets, ...reps });
    }
    const extras = typedExtras && readExtras(typedExtras, kind);
    if (extras && 'problem' in extras) return extras;
    sessions.push({ key, kind, name, distance, distance_unit: distanceUnit, exercises, ...(extras ? { extras } : {}) });
  }
  return { sessions };
}

/** A typed whole number, null when blank. */
function readCount(text: string, most: number): number | null | 'unreadable' {
  if (text.trim() === '') return null;
  const value = Number(text);
  return Number.isInteger(value) && value >= 1 && value <= most ? value : 'unreadable';
}

/** "6:30", "6:30 am", "6 pm" or "18:30" as "06:30" or "18:30". Without am or pm it is the time as written. */
export function readClock(text: string): string | null | 'unreadable' {
  if (text.trim() === '') return null;
  const match = /^(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?(?:m\.?)?$/i.exec(text.trim());
  if (!match) return 'unreadable';
  const [hour, minute, half] = [Number(match[1]), Number(match[2] ?? 0), match[3]?.toLowerCase()];
  if (minute > 59 || (half ? hour < 1 || hour > 12 : hour > 23)) return 'unreadable';
  const hours = half ? (hour % 12) + (half === 'p' ? 12 : 0) : hour;
  return `${String(hours).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function readExtras(typed: ExtrasForm, kind: SessionKind): SessionExtras | { problem: string } {
  const isRun = kind === 'run';
  const minutes = isRun ? readCount(typed.minutes, RACE_PLAN_LIMITS.minutes) : null;
  if (minutes === 'unreadable') return { problem: 'Check the minutes.' };
  // One end alone is both, in either order, as with reps.
  const ends = [typed.effortFrom, typed.effortTo].map((text) => readCount(text, 10));
  if (ends.includes('unreadable')) return { problem: 'Effort goes from 1 to 10.' };
  const efforts = ends.filter((end) => typeof end === 'number');
  const start_time = readClock(typed.startTime);
  if (start_time === 'unreadable') return { problem: 'Write the start time like 6:30 AM.' };
  return {
    ...typed.kept,
    run_kind: isRun ? typed.runKind : null,
    minutes,
    effort_low: efforts.length > 0 ? Math.min(...efforts) : null,
    effort_high: efforts.length > 0 ? Math.max(...efforts) : null,
    steps: typed.steps.trim() || null,
    note: typed.note.trim() || null,
    start_time,
  };
}

/** A typed distance, with a decimal point or comma. Blank is null. */
function readDistance(text: string): number | null | 'unreadable' {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^(\d+([.,]\d*)?|[.,]\d+)$/.test(trimmed)) return 'unreadable';
  const distance = Number(trimmed.replace(',', '.'));
  return distance > 0 && distance <= PLAN_LIMITS.distance ? distance : 'unreadable';
}

type RepRange = Pick<PlanExercise, 'reps_min' | 'reps_max'>;
const NO_REPS: RepRange = { reps_min: null, reps_max: null };

/** A typed rep range, in either order. One end alone is both; both blank is no range. */
function readReps(from: string, to: string): RepRange | 'unreadable' {
  const typed = [from.trim(), to.trim()].filter((text) => text !== '');
  if (typed.length === 0) return NO_REPS;
  if (!typed.every((text) => /^\d+$/.test(text))) return 'unreadable';
  const ends = typed.map(Number);
  const range = { reps_min: Math.min(...ends), reps_max: Math.max(...ends) };
  return range.reps_min >= 1 && range.reps_max <= PLAN_LIMITS.reps ? range : 'unreadable';
}

/** "Push day", "Push day and Easy run", "Push day, Easy run and Pull day". */
const listed = (names: string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** What Train says about `day` (today), after one-off changes: "Today: Push day". Names only, to stay one short line. */
export function todayText(plan: TrainingPlan, day: string): string {
  const { sessions } = sessionsForDay(plan, day);
  if (sessions.length > 0) {
    const names = sessions.map(({ session }) => (session.kind === 'rest' ? DEFAULT_NAMES.rest : session.name));
    return `Today: ${listed(names)}`;
  }
  if (racePlanOn(plan, day)) return 'Nothing planned today';
  return currentWeek(plan).every((planned) => planned.length === 0) ? 'Not set' : 'Nothing planned today';
}

/** The weekday (1 Monday to 7 Sunday) a route param names, or the weekday of `today` when it names none. */
export function weekdayFromParam(param: string | string[] | undefined, today: string): number {
  return typeof param === 'string' && /^[1-7]$/.test(param) ? Number(param) : weekdayOf(today);
}
