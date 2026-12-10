import { describe, expect, it } from '@jest/globals';
import { emptyWorkout, type WorkoutAction } from '@hh/shared';

import { initialWorkoutSession, workoutSessionReducer } from './workout-session';

const run = (actions: WorkoutAction[]) => actions.reduce(workoutSessionReducer, initialWorkoutSession);

describe('workoutSessionReducer', () => {
  it('starts at session 0 with the empty workout', () => {
    expect(initialWorkoutSession).toEqual({ workout: emptyWorkout, session: 0 });
  });

  it('keeps the session when a planned workout begins', () => {
    const planned = run([{ type: 'plan' }]);
    const begun = workoutSessionReducer(planned, { type: 'begin', now: '2026-12-10T10:00:00.000Z' });
    expect(begun.workout.startedAt).toBe('2026-12-10T10:00:00.000Z');
    expect(begun.session).toBe(planned.session);
  });

  it('keeps the session when the workout is edited', () => {
    const planned = run([{ type: 'plan' }]);
    expect(workoutSessionReducer(planned, { type: 'setName', name: 'Push day' }).session).toBe(planned.session);
  });

  it('starts a new session when a workout replaces or clears the current one', () => {
    const now = '2026-12-10T10:00:00.000Z';
    const planned = run([{ type: 'plan' }]);
    expect(workoutSessionReducer(planned, { type: 'start', now }).session).toBeGreaterThan(planned.session);
    expect(workoutSessionReducer(planned, { type: 'plan' }).session).toBeGreaterThan(planned.session);
    expect(workoutSessionReducer(planned, { type: 'planFrom', exercises: [], newKey: () => 'k' }).session).toBeGreaterThan(planned.session);
    expect(workoutSessionReducer(planned, { type: 'startFrom', now, exercises: [], newKey: () => 'k' }).session).toBeGreaterThan(planned.session);
    expect(workoutSessionReducer(planned, { type: 'clear' }).session).toBeGreaterThan(planned.session);
    expect(workoutSessionReducer(planned, { type: 'restore', state: emptyWorkout }).session).toBeGreaterThan(planned.session);
  });

  it('returns the same object when an action changes nothing', () => {
    expect(workoutSessionReducer(initialWorkoutSession, { type: 'clear' })).toBe(initialWorkoutSession);
    expect(workoutSessionReducer(initialWorkoutSession, { type: 'begin', now: '2026-12-10T10:00:00.000Z' })).toBe(initialWorkoutSession);
  });
});
