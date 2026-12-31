import { addDaysToKey, currentWeek, type TrainingPlan } from '@hh/shared';

import { dayKey } from '@/lib/day';

/** The Coach tab resets this when the quiet hours may have started, so a card already open leaves the targets out. */
export const GETTING_STARTED_KEY = ['getting-started'];

/** An account counts as new for this many days after it was made. */
const NEW_ACCOUNT_DAYS = 14;
/** With an entry from longer ago than this, you know your way around. */
const FIRST_DAYS = 3;

/** Whether the account is new on `today`, "YYYY-MM-DD". Not when that cannot be told. */
export function isNewAccount(madeAt: string | undefined, today: string): boolean {
  const made = new Date(madeAt ?? NaN);
  return !Number.isNaN(made.getTime()) && dayKey(made) >= addDaysToKey(today, -NEW_ACCOUNT_DAYS);
}

export type StartStep = { step: 'targets' | 'plan' | 'coach'; done: boolean };

type Input = {
  /** "YYYY-MM-DD" */
  today: string;
  /** When the earliest meal or workout in the log happened. */
  firstEntry: string | null;
  /** An eating concern in the last 24 hours: nothing about targets. */
  quiet: boolean;
  targetsSet: boolean;
  planSet: boolean;
  aiOn: boolean;
};

/** The steps "Getting started" shows a new account. None once the log goes back more than a few days. */
export function startSteps({ today, firstEntry, quiet, targetsSet, planSet, aiOn }: Input): StartStep[] {
  if (firstEntry && dayKey(new Date(firstEntry)) < addDaysToKey(today, -FIRST_DAYS)) return [];
  return [
    ...(quiet ? [] : [{ step: 'targets' as const, done: targetsSet }]),
    { step: 'plan', done: planSet },
    { step: 'coach', done: aiOn },
  ];
}

/** Every step shown is done. In the quiet hours that is without the targets, so they are not suggested right after. */
export const isFinished = (steps: StartStep[]): boolean => steps.length > 0 && steps.every(({ done }) => done);

/** Whether the week as it is now, or a dated plan, has any session. Rest alone is not one. */
export const hasPlannedSession = (plan: TrainingPlan): boolean =>
  [...currentWeek(plan), ...(plan.races ?? []).flatMap(({ days }) => Object.values(days))].flat().some(({ kind }) => kind !== 'rest');

type Beside = {
  /** The day's meals and workouts are on screen. */
  loaded: boolean;
  /** A workout is ready or running. */
  workout: boolean;
  /** A check-in is asking something. */
  checkIn: boolean;
};

/**
 * What Today shows around the first steps, so one thing asks at a time. A workout under way and a check-in win over
 * them. They win over the week to look back on, which a new account has hardly had, and over the Set daily targets
 * link when they show that step. Steps without the targets mean the quiet hours: then the link goes too. While
 * `steps` is null, not known yet, both wait, so nothing swaps in view.
 */
export function todayWith(steps: StartStep[] | null, { loaded, workout, checkIn }: Beside) {
  const shown = steps && loaded && !workout && !checkIn ? steps : [];
  const hasTargets = (some: StartStep[]) => some.some(({ step }) => step === 'targets');
  return {
    steps: shown,
    targetsLink: steps !== null && (steps.length === 0 || hasTargets(steps)) && !hasTargets(shown),
    weekReady: steps?.length === 0,
  };
}
