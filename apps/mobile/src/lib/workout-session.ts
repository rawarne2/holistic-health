import { emptyWorkout, workoutReducer, type WorkoutAction, type WorkoutState } from '@hh/shared';

/**
 * The live workout plus which workout it is. `session` goes up whenever a different workout takes its place
 * (started, planned, cleared, restored), and stays put while the same one changes, including when a planned
 * workout begins and its `startedAt` goes from null to a time. A screen that holds on to a workout across an
 * await compares sessions to tell whether it is still the same one.
 */
export type WorkoutSession = { workout: WorkoutState; session: number };

export const initialWorkoutSession: WorkoutSession = { workout: emptyWorkout, session: 0 };

/** For every action: does it put a different workout in place of the current one? Typed so a new action must be classified. */
const REPLACES_WORKOUT: Record<WorkoutAction['type'], boolean> = {
  start: true,
  startFrom: true,
  plan: true,
  planFrom: true,
  begin: false,
  openForEdit: true,
  addExercise: false,
  addFromCapture: false,
  choose: false,
  notInLibrary: false,
  replaceExercise: false,
  logSet: false,
  editSet: false,
  removeSet: false,
  removeExercise: false,
  setName: false,
  setTimes: false,
  restAdjust: false,
  restSkip: false,
  clear: true,
  restore: true,
};

export function workoutSessionReducer(current: WorkoutSession, action: WorkoutAction): WorkoutSession {
  const workout = workoutReducer(current.workout, action);
  // The reducer returns the same object for an action that changes nothing.
  if (workout === current.workout) return current;
  return { workout, session: REPLACES_WORKOUT[action.type] ? current.session + 1 : current.session };
}
