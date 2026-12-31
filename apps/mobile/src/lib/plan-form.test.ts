import {
  emptyWeek,
  PLAN_LIMITS,
  type Exercise,
  type PlanSession,
  type SetValues,
  type TrainingPlan,
  NO_EXTRAS,
  type SessionExtras,
} from '@hh/shared';
import { describe, expect, it } from '@jest/globals';

import {
  addExercise,
  fillFromWorkout,
  formFromSessions,
  newSession,
  readPlanDay,
  todayText,
  weekdayFromParam,
  type SessionForm,
  clockTime,
  readClock,
  type ExtrasForm,
} from './plan-form';

const exercise = (name: string, kind: Exercise['kind'] = 'weight_reps'): Exercise => ({
  id: name,
  name,
  kind,
  equipment: null,
  body_part: null,
  main_muscle: null,
  secondary_muscles: [],
  is_mine: false,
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
const set = (reps: number | null): SetValues => ({
  reps,
  weight: 100,
  weight_unit: 'lb',
  seconds: null,
  distance: null,
  distance_unit: 'mi',
  is_warmup: false,
});

/** A workout with one exercise and these typed reps. */
const withReps = (repsFrom: string, repsTo: string, picked = exercise('bench press')): SessionForm => {
  const form = addExercise(newSession('workout', 'w', 'imperial'), picked);
  return { ...form, exercises: form.exercises.map((e) => ({ ...e, repsFrom, repsTo })) };
};
const run = (distance: string): SessionForm => ({ ...newSession('run', 'r', 'imperial'), distance });

const saved = (...form: SessionForm[]): PlanSession[] => {
  const read = readPlanDay(form);
  if ('problem' in read) throw new Error(read.problem);
  return read.sessions;
};
const repsOf = (form: SessionForm) => {
  const { reps_min, reps_max } = saved(form)[0].exercises[0];
  return [reps_min, reps_max];
};

describe('formFromSessions and readPlanDay', () => {
  it('gives back the same sessions, keys included', () => {
    const sessions = [
      session('push', {
        name: 'Push day',
        exercises: [
          { exercise: exercise('bench press'), sets: 3, reps_min: 8, reps_max: 12 },
          { exercise: exercise('plank', 'hold'), sets: 2, reps_min: null, reps_max: null },
          { exercise: exercise('dip', 'bodyweight'), sets: 20, reps_min: 10, reps_max: 10 },
        ],
      }),
      session('easy', { kind: 'run', name: 'Easy run', distance: 6.25, distance_unit: 'km' }),
    ];
    expect(readPlanDay(formFromSessions(sessions))).toEqual({ sessions });
    const rest = [session('rest', { kind: 'rest', name: 'Rest day' })];
    expect(readPlanDay(formFromSessions(rest))).toEqual({ sessions: rest });
  });

  it('reads an empty day as no sessions', () => {
    expect(readPlanDay(formFromSessions([]))).toEqual({ sessions: [] });
  });

  it('names a blank workout or run, and asks for the name of an activity', () => {
    expect(saved({ ...newSession('workout', 'w', 'imperial'), name: '  ' })[0].name).toBe('Workout');
    expect(saved(newSession('run', 'r', 'imperial'))[0].name).toBe('Run');
    expect(saved(newSession('rest', 'x', 'imperial'))[0].name).toBe('Rest day');
    expect(readPlanDay([{ ...newSession('activity', 'a', 'imperial'), name: ' ' }])).toEqual({ problem: 'Name the activity.' });
    expect(saved({ ...newSession('activity', 'a', 'imperial'), name: ' Yoga ' })[0].name).toBe('Yoga');
  });

  it('starts a run in your units', () => {
    expect(newSession('run', 'r', 'imperial').distanceUnit).toBe('mi');
    expect(newSession('run', 'r', 'metric').distanceUnit).toBe('km');
  });

  it('reads a distance, with a point or a comma', () => {
    expect(saved(run(' '))[0].distance).toBeNull();
    expect(saved(run('6,2'))[0].distance).toBe(6.2);
    expect(saved(run('.5'))[0].distance).toBe(0.5);
    expect(saved(run('500'))[0].distance).toBe(500);
  });

  it.each(['0', 'abc', '501', '1.2.3', '-3', '.'])('stops at the distance "%s"', (distance) => {
    expect(readPlanDay([run(distance)])).toEqual({ problem: 'Check the distance.' });
  });

  it('puts reps in order, and one end alone is both', () => {
    expect(repsOf(withReps('12', '8'))).toEqual([8, 12]);
    expect(repsOf(withReps('8', ''))).toEqual([8, 8]);
    expect(repsOf(withReps('', '8'))).toEqual([8, 8]);
    expect(repsOf(withReps('', ' '))).toEqual([null, null]);
    expect(repsOf(withReps('1', '100'))).toEqual([1, 100]);
  });

  it.each(['abc', '0', '101', '8.5'])('stops at the reps "%s", at either end', (reps) => {
    const problem = { problem: 'Check the reps for Bench press.' };
    expect(readPlanDay([withReps(reps, '')])).toEqual(problem);
    expect(readPlanDay([withReps('8', reps)])).toEqual(problem);
  });

  it('plans no reps for a hold or cardio', () => {
    expect(repsOf(withReps('8', '12', exercise('plank', 'hold')))).toEqual([null, null]);
    expect(repsOf(withReps('abc', '', exercise('row', 'cardio')))).toEqual([null, null]);
  });
});

describe('addExercise', () => {
  it('gives every row its own id, also after one was removed', () => {
    let form = newSession('workout', 'w', 'imperial');
    for (const name of ['a', 'b', 'c']) form = addExercise(form, exercise(name));
    form = addExercise({ ...form, exercises: form.exercises.slice(1) }, exercise('d'));
    expect(form.exercises.map((e) => e.exercise.name)).toEqual(['b', 'c', 'd']);
    expect(new Set(form.exercises.map((e) => e.id)).size).toBe(3);
  });

  it('stops at the most a session takes', () => {
    let form = newSession('workout', 'w', 'imperial');
    for (let i = 0; i < PLAN_LIMITS.exercises + 2; i += 1) form = addExercise(form, exercise(`e${i}`));
    expect(form.exercises).toHaveLength(PLAN_LIMITS.exercises);
  });
});

describe('fillFromWorkout', () => {
  const logged = [{ exercise: exercise('bench press'), sets: [set(8), set(12)] }];

  it('fills in the exercises, and the name when it is blank', () => {
    const filled = fillFromWorkout(newSession('workout', 'w', 'imperial'), 'Morning workout', logged);
    expect(saved(filled)).toEqual([
      session('w', {
        name: 'Morning workout',
        exercises: [{ exercise: exercise('bench press'), sets: 2, reps_min: 8, reps_max: 12 }],
      }),
    ]);
  });

  it('keeps a typed name, and cuts a long one to what a plan takes', () => {
    const typed = { ...newSession('workout', 'w', 'imperial'), name: 'Push day' };
    expect(fillFromWorkout(typed, 'Morning workout', logged).name).toBe('Push day');
    const long = fillFromWorkout(newSession('workout', 'w', 'imperial'), 'x'.repeat(120), logged);
    expect(long.name).toHaveLength(PLAN_LIMITS.name);
  });
});

describe('todayText', () => {
  const wednesday = '2026-12-23';
  const planWith = (weekday: number, sessions: PlanSession[], changes: TrainingPlan['changes'] = []): TrainingPlan => ({
    versions: [{ effective_from: '2026-12-01', days: emptyWeek().map((day, i) => (i === weekday - 1 ? sessions : day)) }],
    changes,
  });

  it('says what today is', () => {
    const exercises = [{ exercise: exercise('bench press'), sets: 3, reps_min: 8, reps_max: 12 }];
    const push = session('push', { name: 'Push day', exercises });
    const easy = session('easy', { kind: 'run', name: 'Easy run', distance: 5 });
    const pull = session('pull', { name: 'Pull day', exercises });
    expect(todayText(planWith(3, [push]), wednesday)).toBe('Today: Push day');
    expect(todayText(planWith(3, [push, easy]), wednesday)).toBe('Today: Push day and Easy run');
    const pullMovedHere = [{ date: '2026-12-22', session_key: 'pull', moved_to: wednesday }];
    const three = planWith(3, [push, easy], pullMovedHere);
    three.versions[0].days[1] = [pull];
    expect(todayText(three, wednesday)).toBe('Today: Push day, Easy run and Pull day');
    expect(todayText(planWith(3, [session('r', { kind: 'rest', name: 'Rest day' })]), wednesday)).toBe('Today: Rest day');
    expect(todayText(planWith(4, [push]), wednesday)).toBe('Nothing planned today');
  });

  it('follows one-off changes', () => {
    const push = session('push', { name: 'Push day' });
    const moved = planWith(2, [push], [{ date: '2026-12-22', session_key: 'push', moved_to: wednesday }]);
    expect(todayText(moved, wednesday)).toBe('Today: Push day');
    const skipped = planWith(3, [push], [{ date: wednesday, session_key: 'push', moved_to: null }]);
    expect(todayText(skipped, wednesday)).toBe('Nothing planned today');
  });

  it('says when no week is set', () => {
    expect(todayText({ versions: [], changes: [] }, wednesday)).toBe('Not set');
    expect(todayText(planWith(1, []), wednesday)).toBe('Not set');
  });
});

describe('weekdayFromParam', () => {
  it('takes 1 to 7, and anything else is the weekday of today', () => {
    expect(weekdayFromParam('1', '2026-12-23')).toBe(1);
    expect(weekdayFromParam('7', '2026-12-23')).toBe(7);
    for (const param of [undefined, '', '0', '8', '1.5', 'abc', ['1', '2']]) {
      expect(weekdayFromParam(param, '2026-12-23')).toBe(3);
    }
  });
});

describe('a day of a dated plan', () => {
  const extras: SessionExtras = { ...NO_EXTRAS, run_kind: 'workout', effort_low: 7, effort_high: 8, steps: 'Hard', reason: 'First one', note: 'Hat', start_time: '06:30' };
  const run: PlanSession = { key: 't', kind: 'run', name: 'Threshold', distance: 5, distance_unit: 'mi', exercises: [], extras };
  const readOne = (change: Partial<ExtrasForm>) => {
    const [form] = formFromSessions([run], true);
    return readPlanDay([{ ...form, extras: { ...form.extras!, ...change } }]);
  };

  it('comes back as it was when nothing is changed, also what the form does not show', () => {
    expect(readOne({})).toEqual({ sessions: [run] });
    const plain = { ...run, extras: undefined };
    expect(readPlanDay(formFromSessions([plain], true))).toEqual({ sessions: [{ ...run, extras: NO_EXTRAS }] });
    expect(readPlanDay(formFromSessions([plain]))).toEqual({ sessions: [{ key: 't', kind: 'run', name: 'Threshold', distance: 5, distance_unit: 'mi', exercises: [] }] });
  });

  it('reads one end of the effort as both, and either order', () => {
    expect(readOne({ effortFrom: '', effortTo: '6' })).toMatchObject({ sessions: [{ extras: { effort_low: 6, effort_high: 6 } }] });
    expect(readOne({ effortFrom: '8', effortTo: '5' })).toMatchObject({ sessions: [{ extras: { effort_low: 5, effort_high: 8 } }] });
  });

  it('says what cannot be read', () => {
    expect(readOne({ minutes: '601' })).toEqual({ problem: 'Check the minutes.' });
    expect(readOne({ effortFrom: '11' })).toEqual({ problem: 'Effort goes from 1 to 10.' });
    expect(readOne({ startTime: 'dawn' })).toEqual({ problem: 'Write the start time like 6:30 AM.' });
  });

  it('keeps what is only for a run off another session', () => {
    const [form] = formFromSessions([run], true);
    expect(readPlanDay([{ ...form, kind: 'activity' }])).toMatchObject({ sessions: [{ distance: null, extras: { run_kind: null, minutes: null, effort_low: 7, steps: 'Hard', note: 'Hat' } }] });
  });

  it.each([['6:30', '06:30'], ['6:30 am', '06:30'], ['6 PM', '18:00'], ['12 am', '00:00'], ['12:15p.m.', '12:15'], ['18:05', '18:05'], ['', null], ['13 pm', 'unreadable'], ['24:00', 'unreadable'], ['6:75', 'unreadable']])(
    'reads the time %s',
    (typed, time) => expect(readClock(typed)).toBe(time),
  );

  it('has nothing planned on an empty day, with or without a weekly plan', () => {
    const race = { id: 'r', name: 'R', race_date: null, race_m: null, starts_on: '2027-01-04', ends_on: '2027-01-17', ended_on: null, days: {} };
    expect(todayText({ versions: [], changes: [], races: [race] }, '2027-01-05')).toBe('Nothing planned today');
    expect(todayText({ versions: [], changes: [], races: [race] }, '2027-01-18')).toBe('Not set');
  });

  it('writes a time as a person would', () => {
    expect(['00:00', '06:30', '12:05', '18:00'].map(clockTime)).toEqual(['12:00 AM', '6:30 AM', '12:05 PM', '6:00 PM']);
  });
});
