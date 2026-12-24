import {
  currentWeek,
  PLAN_LIMITS,
  planFromWorkout,
  sessionsForDay,
  weekdayOf,
  type DistanceUnit,
  type Exercise,
  type PlanExercise,
  type PlanSession,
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

/** A session in the form. The name and distance are as typed. */
export type SessionForm = {
  /** Stays when the session is edited, so a one-off move or skip still finds it. */
  key: string;
  kind: SessionKind;
  name: string;
  distance: string;
  distanceUnit: DistanceUnit;
  exercises: PlanExerciseForm[];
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

export function formFromSessions(sessions: PlanSession[]): PlanDayForm {
  return sessions.map(({ key, kind, name, distance, distance_unit, exercises }) => ({
    key,
    kind,
    name,
    distance: shown(distance),
    distanceUnit: distance_unit,
    exercises: exercises.map(exerciseForm),
  }));
}

export function newSession(kind: SessionKind, key: string, units: Units): SessionForm {
  return { key, kind, name: '', distance: '', distanceUnit: units === 'imperial' ? 'mi' : 'km', exercises: [] };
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
  for (const { key, kind, name: typedName, distance: typedDistance, distanceUnit, exercises: typed } of form) {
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
    sessions.push({ key, kind, name, distance, distance_unit: distanceUnit, exercises });
  }
  return { sessions };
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
  return currentWeek(plan).every((planned) => planned.length === 0) ? 'Not set' : 'Nothing planned today';
}

/** The weekday (1 Monday to 7 Sunday) a route param names, or the weekday of `today` when it names none. */
export function weekdayFromParam(param: string | string[] | undefined, today: string): number {
  return typeof param === 'string' && /^[1-7]$/.test(param) ? Number(param) : weekdayOf(today);
}
