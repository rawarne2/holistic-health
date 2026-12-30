import type { PlanSession, TrainingPlan } from '@hh/shared';
import { describe, expect, it } from '@jest/globals';

import { hasPlannedSession, isFinished, isNewAccount, startSteps, todayWith, type StartStep } from './getting-started-logic';

const TODAY = '2026-12-30';
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).toISOString();

describe('isNewAccount', () => {
  it('is new for its first two weeks, by the local calendar day', () => {
    expect(isNewAccount(at(30, 0), TODAY)).toBe(true);
    expect(isNewAccount(at(16, 0), TODAY)).toBe(true);
    expect(isNewAccount(at(15, 23), TODAY)).toBe(false);
  });

  it('is not new when it cannot be told', () => {
    expect(isNewAccount(undefined, TODAY)).toBe(false);
    expect(isNewAccount('', TODAY)).toBe(false);
  });
});

describe('startSteps', () => {
  const nothing = { today: TODAY, firstEntry: null, quiet: false, targetsSet: false, planSet: false, aiOn: false };
  const names = (input: Partial<Parameters<typeof startSteps>[0]>) =>
    startSteps({ ...nothing, ...input }).map(({ step }) => step);

  it('offers all three to someone with nothing yet', () => {
    expect(startSteps(nothing)).toEqual([
      { step: 'targets', done: false },
      { step: 'plan', done: false },
      { step: 'coach', done: false },
    ]);
  });

  it('shows what is really there as done', () => {
    expect(startSteps({ ...nothing, targetsSet: true, aiOn: true })).toEqual([
      { step: 'targets', done: true },
      { step: 'plan', done: false },
      { step: 'coach', done: true },
    ]);
  });

  it('stays while the first entry is at most three days back, and not after', () => {
    expect(names({ firstEntry: at(30) })).toHaveLength(3);
    expect(names({ firstEntry: at(27, 0) })).toHaveLength(3);
    expect(names({ firstEntry: at(26, 23) })).toEqual([]);
  });

  it('leaves the targets out in the quiet hours, done or not', () => {
    expect(names({ quiet: true })).toEqual(['plan', 'coach']);
    expect(names({ quiet: true, targetsSet: true })).toEqual(['plan', 'coach']);
  });
});

describe('isFinished', () => {
  it('needs every step shown to be done', () => {
    expect(isFinished([{ step: 'plan', done: true }, { step: 'coach', done: true }])).toBe(true);
    expect(isFinished([{ step: 'plan', done: true }, { step: 'coach', done: false }])).toBe(false);
  });

  it('is not finished when there was nothing to show', () => {
    expect(isFinished([])).toBe(false);
  });
});

describe('todayWith', () => {
  const all: StartStep[] = [{ step: 'targets', done: false }, { step: 'plan', done: false }, { step: 'coach', done: false }];
  const free = { loaded: true, workout: false, checkIn: false };

  it('takes the place of the targets link and of the week to look back on', () => {
    expect(todayWith(all, free)).toEqual({ steps: all, targetsLink: false, weekReady: false });
  });

  it('gives way to a workout under way, a check-in, and a day still loading', () => {
    for (const busy of [{ workout: true }, { checkIn: true }, { loaded: false }]) {
      expect(todayWith(all, { ...free, ...busy }).steps).toEqual([]);
    }
  });

  it('gives the targets link back when it gives way', () => {
    expect(todayWith(all, { ...free, checkIn: true }).targetsLink).toBe(true);
  });

  it('leaves the targets link out too in the quiet hours', () => {
    const quiet = all.slice(1);
    expect(todayWith(quiet, free).targetsLink).toBe(false);
    expect(todayWith(quiet, { ...free, checkIn: true }).targetsLink).toBe(false);
  });

  it('changes nothing for everyone else', () => {
    expect(todayWith([], free)).toEqual({ steps: [], targetsLink: true, weekReady: true });
  });

  it('holds back what it may replace until it is known', () => {
    expect(todayWith(null, free)).toEqual({ steps: [], targetsLink: false, weekReady: false });
  });
});

describe('hasPlannedSession', () => {
  const session = (kind: PlanSession['kind']): PlanSession => ({ key: kind, kind, name: kind, distance: null, distance_unit: 'mi', exercises: [] });
  const plan = (...monday: PlanSession[]): TrainingPlan => ({
    versions: [{ effective_from: TODAY, days: [monday, [], [], [], [], [], []] }],
    changes: [],
  });

  it('counts a workout, a run or another activity', () => {
    for (const kind of ['workout', 'run', 'activity'] as const) expect(hasPlannedSession(plan(session(kind)))).toBe(true);
  });

  it('does not count no plan, an empty week, or only rest', () => {
    expect(hasPlannedSession({ versions: [], changes: [] })).toBe(false);
    expect(hasPlannedSession(plan())).toBe(false);
    expect(hasPlannedSession(plan(session('rest')))).toBe(false);
  });

  it('goes by the week as it is now', () => {
    const cleared = { effective_from: TODAY, days: [[], [], [], [], [], [], []] };
    const before = { effective_from: '2026-12-28', days: [[session('run')], [], [], [], [], [], []] };
    expect(hasPlannedSession({ versions: [cleared, before], changes: [] })).toBe(false);
  });
});
