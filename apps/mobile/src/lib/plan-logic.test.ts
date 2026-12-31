import { describe, expect, it } from '@jest/globals';
import { emptyWeek, sessionsForDay, type Exercise, type PlanSession, type Run, type TrainingPlan } from '@hh/shared';

import { awayFrom, closedNames, exerciseNames, loggedForPlan, loggedOnDay, sessionDetail, spokenSets, toSessionRows, undoChange, withChange } from './plan-logic';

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

describe('runs and the plan', () => {
  const run = (id: string, miles: number, at: Date) => ({ id, distance_m: miles * 1609.344, started_at: at.toISOString() }) as Run;
  // 2027-01-05 is a Tuesday.
  const plan: TrainingPlan = {
    versions: [
      {
        effective_from: '2026-12-01',
        days: emptyWeek().map((day, i) => (i === 1 ? [session('t', { kind: 'run', name: 'Threshold run', distance: 5 })] : day)),
      },
    ],
    changes: [],
  };

  it('names the planned run each run closes, and nothing for a second one that day', () => {
    const near = run('near', 5.1, new Date(2027, 0, 5, 18));
    const extra = run('extra', 2, new Date(2027, 0, 5, 7));
    const other = run('other', 5, new Date(2027, 0, 6, 7));
    expect([...closedNames(plan, [extra, near, other])]).toEqual([['near', 'Threshold run']]);
  });

  it('counts a run that starts at 11:50 pm on that day', () => {
    expect(closedNames(plan, [run('late', 5, new Date(2027, 0, 5, 23, 50))]).get('late')).toBe('Threshold run');
  });

  it('puts the day\'s workouts and runs together for the plan', () => {
    const lift = { id: 'w', started_at: '', ended_at: '', name: 'Push day', exercises: [] };
    expect(loggedOnDay([lift], [run('r', 1, new Date(2027, 0, 5))])).toEqual([
      { name: 'Push day', cardioOnly: false },
      { name: null, cardioOnly: false, run: { meters: 1609.344 } },
    ]);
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

describe('spokenSets', () => {
  it('says what "3 x 8 to 12" shows', () => {
    expect(spokenSets({ sets: 3, reps_min: 8, reps_max: 12 }, 'weight_reps')).toBe('3 sets of 8 to 12 reps');
    expect(spokenSets({ sets: 1, reps_min: 5, reps_max: 5 }, 'bodyweight')).toBe('1 set of 5 reps');
    expect(spokenSets({ sets: 2, reps_min: 1, reps_max: 1 }, 'weight_reps')).toBe('2 sets of 1 rep');
    expect(spokenSets({ sets: 3, reps_min: null, reps_max: null }, 'weight_reps')).toBe('3 sets');
    expect(spokenSets({ sets: 1, reps_min: null, reps_max: null }, 'hold')).toBe('1 set');
  });
});

describe('exerciseNames', () => {
  const planned = (...ids: string[]) =>
    session('Push', { exercises: ids.map((id) => ({ exercise: exercise(id), sets: 3, reps_min: null, reps_max: null })) });

  it('lists them, and counts the rest of a long workout', () => {
    expect(exerciseNames(planned('bench press'))).toBe('Bench press');
    expect(exerciseNames(planned('a', 'b', 'c', 'd', 'e'))).toBe('A, B, C, D, E');
    expect(exerciseNames(planned('a', 'b', 'c', 'd', 'e', 'f'))).toBe('A, B, C, D and 2 more');
  });

  it('is empty for a session without exercises', () => {
    expect(exerciseNames(planned())).toBe('');
    expect(exerciseNames(session('Easy run', { kind: 'run', distance: 5 }))).toBe('');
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
