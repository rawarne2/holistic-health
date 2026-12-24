import {
  emptyWeek,
  ExerciseSchema,
  SESSION_KINDS,
  sessionsForDay,
  sessionSummary,
  type DaySession,
  type LoggedForPlan,
  type PlanChange,
  type PlanSession,
  type TrainingPlan,
} from '@hh/shared';
import { z } from 'zod';

import type { LoggedWorkout } from '@/lib/workouts';

const VersionRowSchema = z.object({
  /** The local day this version starts on, "YYYY-MM-DD". */
  effective_from: z.string(),
  training_plan_sessions: z.array(
    z.object({
      weekday: z.number().int().min(1).max(7),
      position: z.number(),
      session_key: z.string(),
      kind: z.enum(SESSION_KINDS),
      name: z.string(),
      distance: z.number().nullable(),
      distance_unit: z.enum(['mi', 'km']),
      training_plan_exercises: z.array(
        z.object({
          position: z.number(),
          sets: z.number(),
          reps_min: z.number().nullable(),
          reps_max: z.number().nullable(),
          exercises: ExerciseSchema.omit({ is_mine: true }).extend({ owner_id: z.string().nullable() }),
        }),
      ),
    }),
  ),
});

const ChangeRowSchema = z.object({ date: z.string(), session_key: z.string(), moved_to: z.string().nullable() });

const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;

/** The plan from its database rows. Nested rows come in no promised order, so everything is put in order here. */
export function toTrainingPlan(versionRows: unknown, changeRows: unknown): TrainingPlan {
  const versions = VersionRowSchema.array()
    .parse(versionRows)
    .map((row) => {
      const days = emptyWeek();
      for (const saved of [...row.training_plan_sessions].sort(byPosition)) {
        const { weekday, session_key, kind, name, distance, distance_unit } = saved;
        const exercises = [...saved.training_plan_exercises]
          .sort(byPosition)
          .map(({ sets, reps_min, reps_max, exercises: { owner_id, ...exercise } }) => ({
            exercise: { ...exercise, is_mine: owner_id !== null },
            sets,
            reps_min,
            reps_max,
          }));
        days[weekday - 1].push({ key: session_key, kind, name, distance, distance_unit, exercises });
      }
      return { effective_from: row.effective_from, days };
    })
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return { versions, changes: ChangeRowSchema.array().parse(changeRows) };
}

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

/** What `sessionSummary` says after the name: "5 exercises", "5 mi", or nothing. */
export function sessionDetail(session: PlanSession): string {
  if (session.kind === 'rest') return '';
  return sessionSummary({ ...session, name: '' }).replace(' · ', '');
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
