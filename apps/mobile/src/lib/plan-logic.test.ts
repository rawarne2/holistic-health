import { describe, expect, it } from '@jest/globals';
import { sessionsForDay, type Exercise, type PlanSession, type TrainingPlan } from '@hh/shared';

import { awayFrom, loggedForPlan, sessionDetail, toSessionRows, toTrainingPlan, undoChange, withChange } from './plan-logic';

const exerciseRow = (id: string, owner_id: string | null = null) => ({
  id,
  owner_id,
  name: id,
  kind: 'weight_reps',
  equipment: null,
  body_part: null,
  main_muscle: null,
  secondary_muscles: [],
});
const exercise = (id: string, kind: Exercise['kind'] = 'weight_reps', is_mine = false): Exercise => ({
  id,
  name: id,
  kind,
  equipment: null,
  body_part: null,
  main_muscle: null,
  secondary_muscles: [],
  is_mine,
});
const session = (key: string, extra: Partial<PlanSession> = {}): PlanSession => ({
  key,
  kind: 'workout',
  name: key,
  distance: null,
  distance_unit: 'mi',
  exercises: [],
  ...extra,
});
const sessionRow = (weekday: number, position: number, session_key: string, extra = {}) => ({
  weekday,
  position,
  session_key,
  kind: 'workout',
  name: session_key,
  distance: null,
  distance_unit: 'mi',
  training_plan_exercises: [],
  ...extra,
});

describe('toTrainingPlan', () => {
  it('puts sessions on their weekday and everything in order, whatever order the rows come in', () => {
    const plan = toTrainingPlan(
      [
        {
          effective_from: '2026-12-21',
          training_plan_sessions: [
            sessionRow(7, 0, 'long', { kind: 'run', distance: 6.2, distance_unit: 'km' }),
            sessionRow(1, 1, 'core'),
            sessionRow(1, 0, 'push', {
              training_plan_exercises: [
                { position: 1, sets: 2, reps_min: null, reps_max: null, exercises: exerciseRow('mine', 'me') },
                { position: 0, sets: 3, reps_min: 8, reps_max: 12, exercises: exerciseRow('bench') },
              ],
            }),
          ],
        },
      ],
      [{ date: '2026-12-21', session_key: 'push', moved_to: null }],
    );
    const { days } = plan.versions[0];
    expect(days).toHaveLength(7);
    expect(days[0].map((s) => s.key)).toEqual(['push', 'core']);
    expect(days[0][0].exercises).toEqual([
      { exercise: exercise('bench'), sets: 3, reps_min: 8, reps_max: 12 },
      { exercise: exercise('mine', 'weight_reps', true), sets: 2, reps_min: null, reps_max: null },
    ]);
    expect(days[6]).toEqual([session('long', { kind: 'run', distance: 6.2, distance_unit: 'km' })]);
    expect(days[2]).toEqual([]);
    expect(plan.changes).toEqual([{ date: '2026-12-21', session_key: 'push', moved_to: null }]);
  });

  it('puts the newest version first', () => {
    const row = (effective_from: string) => ({ effective_from, training_plan_sessions: [] });
    const plan = toTrainingPlan([row('2026-12-01'), row('2026-12-21')], []);
    expect(plan.versions.map((v) => v.effective_from)).toEqual(['2026-12-21', '2026-12-01']);
  });

  it('throws on a row it does not understand', () => {
    expect(() =>
      toTrainingPlan([{ effective_from: '2026-12-21', training_plan_sessions: [sessionRow(1, 0, 'x', { kind: 'swim' })] }], []),
    ).toThrow();
  });
});

describe('toSessionRows', () => {
  it('lists every session with its weekday, and exercises by id', () => {
    const days: PlanSession[][] = [[], [], [], [], [], [], []];
    days[0] = [session('push', { exercises: [{ exercise: exercise('bench'), sets: 3, reps_min: 8, reps_max: 12 }] }), session('core')];
    days[6] = [session('long', { kind: 'run', distance: 6.2 })];
    expect(toSessionRows(days)).toEqual([
      {
        weekday: 1,
        key: 'push',
        kind: 'workout',
        name: 'push',
        distance: null,
        distance_unit: 'mi',
        exercises: [{ exercise_id: 'bench', sets: 3, reps_min: 8, reps_max: 12 }],
      },
      { weekday: 1, key: 'core', kind: 'workout', name: 'core', distance: null, distance_unit: 'mi', exercises: [] },
      { weekday: 7, key: 'long', kind: 'run', name: 'long', distance: 6.2, distance_unit: 'mi', exercises: [] },
    ]);
  });
});

describe('loggedForPlan', () => {
  const logged = (...kinds: Exercise['kind'][]) => ({
    id: 'w',
    started_at: '',
    ended_at: '',
    name: 'Push day',
    exercises: kinds.map((kind) => ({ exercise: exercise(kind, kind), sets: [] })),
  });

  it('is cardio only when every exercise is cardio', () => {
    expect(loggedForPlan(logged('cardio', 'cardio'))).toEqual({ name: 'Push day', cardioOnly: true });
    expect(loggedForPlan(logged('cardio', 'weight_reps')).cardioOnly).toBe(false);
    expect(loggedForPlan(logged()).cardioOnly).toBe(false);
  });
});

describe('sessionDetail', () => {
  it('is what follows the name', () => {
    const bench = { exercise: exercise('bench'), sets: 3, reps_min: null, reps_max: null };
    expect(sessionDetail(session('A · B', { exercises: [bench] }))).toBe('1 exercise');
    expect(sessionDetail(session('Easy run', { kind: 'run', distance: 5 }))).toBe('5 mi');
    expect(sessionDetail(session('Yoga', { kind: 'activity' }))).toBe('');
    expect(sessionDetail(session('Rest', { kind: 'rest' }))).toBe('');
  });
});

describe('changes to one week', () => {
  const wed = '2026-12-23';
  const fri = '2026-12-25';
  const days: PlanSession[][] = [[], [], [session('push'), session('core')], [], [], [], []];
  const plan: TrainingPlan = { versions: [{ effective_from: '2026-12-21', days }], changes: [] };
  const push = { date: wed, session_key: 'push' };

  it('replaces only the change to the same session on the same date', () => {
    const others = [
      { date: wed, session_key: 'core', moved_to: null },
      { date: '2026-12-16', session_key: 'push', moved_to: null },
    ];
    const moved = withChange({ ...plan, changes: [...others, { ...push, moved_to: fri }] }, push, { ...push, moved_to: null });
    expect(moved.changes).toEqual([...others, { ...push, moved_to: null }]);
    expect(withChange(moved, push, null).changes).toEqual(others);
  });

  it('lists the sessions planned for the day that left it', () => {
    const skipped = withChange(plan, push, { ...push, moved_to: null });
    expect(awayFrom(skipped, wed, [])).toEqual([{ session: days[2][0], plannedFor: wed, movedTo: null }]);
  });

  it('lists a session moved here only once it has left again', () => {
    const here = [{ session: days[2][0], plannedFor: wed }];
    const arrived = withChange(plan, push, { ...push, moved_to: fri });
    expect(awayFrom(arrived, fri, here)).toEqual([]);
    const skipped = withChange(arrived, push, { ...push, moved_to: null });
    expect(awayFrom(skipped, fri, here)).toEqual([{ session: days[2][0], plannedFor: wed, movedTo: null }]);
  });

  it('undoes a change to a session planned for the day by removing it', () => {
    const skipped = withChange(plan, push, { ...push, moved_to: null });
    const [away] = awayFrom(skipped, wed, []);
    expect(undoChange(away, wed)).toBeNull();
  });

  it('brings a session moved here back to this day, not to the day it was planned for', () => {
    const here = [{ session: days[2][0], plannedFor: wed }];
    for (const movedTo of [null, '2026-12-27']) {
      const left = withChange(plan, push, { ...push, moved_to: movedTo });
      const [away] = awayFrom(left, fri, here);
      const undone = withChange(left, push, undoChange(away, fri));
      expect(undone.changes).toEqual([{ ...push, moved_to: fri }]);
      expect(sessionsForDay(undone, fri).sessions).toEqual(here);
      expect(awayFrom(undone, fri, here)).toEqual([]);
    }
  });
});
