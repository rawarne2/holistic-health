import {
  closedBy,
  plannedSetsText,
  sessionsForDay,
  sessionSummary,
  type DaySession,
  type ExerciseKind,
  type LoggedForPlan,
  type PlanChange,
  type PlannedSets,
  type PlanSession,
  type Run,
  type TrainingPlan,
} from '@hh/shared';

import { dayKey } from '@/lib/day';
import { displayName } from '@/lib/exercise-name';
import type { LoggedWorkout } from '@/lib/workouts';

/** A week as `save_training_plan` takes it: every session in order, with its weekday (1 is Monday). */
export function toSessionRows(days: PlanSession[][]) {
  return days.flatMap((sessions, index) =>
    sessions.map(({ exercises, ...session }) => ({
      weekday: index + 1,
      ...session,
      exercises: exercises.map(({ exercise, ...planned }) => ({ exercise_id: exercise.id, ...planned })),
    })),
  );
}

/** What the plan needs to know about a logged workout to tell which session it closes. */
export const loggedForPlan = ({ name, exercises }: LoggedWorkout): LoggedForPlan => ({
  name,
  cardioOnly: exercises.length > 0 && exercises.every(({ exercise }) => exercise.kind === 'cardio'),
});

/** The same for a run from the run log. */
export const runForPlan = ({ distance_m }: Pick<Run, 'distance_m'>): LoggedForPlan => ({
  name: null,
  cardioOnly: false,
  run: { meters: distance_m },
});

/** Everything logged on a day, as the plan sees it. */
export const loggedOnDay = (workouts: LoggedWorkout[], runs: Pick<Run, 'distance_m'>[]): LoggedForPlan[] => [
  ...workouts.map(loggedForPlan),
  ...runs.map(runForPlan),
];

/**
 * The name of the planned session each run closes, by run id, on the local day it started. Runs choose before any
 * workout does, so the workouts do not matter; all of a day's runs do.
 */
export function closedNames(plan: TrainingPlan, runs: Pick<Run, 'id' | 'distance_m' | 'started_at'>[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const day of new Set(runs.map((run) => dayKey(new Date(run.started_at))))) {
    const own = runs.filter((run) => dayKey(new Date(run.started_at)) === day);
    closedBy(sessionsForDay(plan, day).sessions, own.map(runForPlan)).forEach((closed, i) => {
      if (closed) names.set(own[i].id, closed.session.name);
    });
  }
  return names;
}

/** What `sessionSummary` says after the name: "5 exercises", "5 mi", or nothing. */
export function sessionDetail(session: PlanSession): string {
  if (session.kind === 'rest') return '';
  return sessionSummary({ ...session, name: '' }).replace(' · ', '');
}

/** `plannedSetsText` in words, for VoiceOver: "3 sets of 8 to 12 reps". */
export function spokenSets(plan: PlannedSets, kind: ExerciseKind): string {
  const sets = `${plan.sets} ${plan.sets === 1 ? 'set' : 'sets'}`;
  const [, reps] = plannedSetsText(plan, kind).split(' x ');
  return reps ? `${sets} of ${reps} ${reps === '1' ? 'rep' : 'reps'}` : sets;
}

/** Exercises a week's row names before it counts the rest. */
const NAMED = 4;

/** "Bench press, Dip", or "Bench press, Dip, Fly, Push-up and 3 more". Empty without exercises. */
export function exerciseNames({ exercises }: PlanSession): string {
  const names = exercises.map(({ exercise }) => displayName(exercise.name));
  // One more than that is simply named.
  if (names.length <= NAMED + 1) return names.join(', ');
  return `${names.slice(0, NAMED).join(', ')} and ${names.length - NAMED} more`;
}

/** Which session a one-off change is for: the day it was planned for, and its key. */
export type ChangeId = Pick<PlanChange, 'date' | 'session_key'>;

export const findChange = (plan: TrainingPlan, id: ChangeId): PlanChange | null =>
  plan.changes.find((c) => c.date === id.date && c.session_key === id.session_key) ?? null;

/** The plan with this session's change replaced by `change`, or without one when null. */
export function withChange(plan: TrainingPlan, id: ChangeId, change: PlanChange | null): TrainingPlan {
  const others = plan.changes.filter((c) => c.date !== id.date || c.session_key !== id.session_key);
  return { ...plan, changes: change ? [...others, change] : others };
}

export type LeftSession = DaySession & { movedTo: string | null };

/**
 * The sessions that left `day`: those planned for it, and any of `leftHere` (sessions that had been moved to
 * `day` and were moved on or skipped from there, which the plan itself no longer ties to `day`).
 */
export function awayFrom(plan: TrainingPlan, day: string, leftHere: DaySession[]): LeftSession[] {
  const own = sessionsForDay(plan, day).away.map(({ session, movedTo }) => ({ session, plannedFor: day, movedTo }));
  const others = leftHere.flatMap((left): LeftSession[] => {
    const change = findChange(plan, { date: left.plannedFor, session_key: left.session.key });
    return change && change.moved_to !== day ? [{ ...left, movedTo: change.moved_to }] : [];
  });
  return [...own, ...others];
}

/**
 * What Undo puts in place of the change that sent `left` away from `day`: null (no change) when the plan has the
 * session on `day`, or the move that had brought it here.
 */
export const undoChange = (left: LeftSession, day: string): PlanChange | null =>
  left.plannedFor === day ? null : { date: left.plannedFor, session_key: left.session.key, moved_to: day };
