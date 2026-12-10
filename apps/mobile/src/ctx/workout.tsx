import AsyncStorage from '@react-native-async-storage/async-storage';
import { emptyWorkout, type WorkoutAction, type WorkoutState } from '@hh/shared';
import { createContext, use, useCallback, useEffect, useReducer, useRef, type ReactNode } from 'react';

import { initialWorkoutSession, workoutSessionReducer } from '@/lib/workout-session';

const STORAGE_KEY = 'workout:v1';

type WorkoutContextValue = {
  workout: WorkoutState;
  /** Which workout this is: stays the same when a planned workout begins, changes when another takes its place. */
  session: number;
  dispatch: (action: WorkoutAction) => void;
};

const WorkoutContext = createContext<WorkoutContextValue | null>(null);

let nextKey = 0;
/** A local id for a new exercise or set in the workout. */
export const newWorkoutKey = () => `${Date.now().toString(36)}-${(nextKey++).toString(36)}`;

/** A light check that stored JSON looks like a live workout before restoring it. */
function looksLikeLiveWorkout(value: unknown): value is WorkoutState {
  if (typeof value !== 'object' || value === null) return false;
  const { mode, exercises } = value as { mode?: unknown; exercises?: unknown };
  return mode === 'live' && Array.isArray(exercises);
}

/**
 * Holds the one live workout and keeps it on the phone, so it survives closing the app.
 * A workout being edited is not stored: it is already saved in the database.
 */
export function WorkoutProvider({ children }: { children: ReactNode }) {
  const [{ workout, session }, baseDispatch] = useReducer(workoutSessionReducer, initialWorkoutSession);
  const restored = useRef(false);
  // A clear that arrives before the saved workout is read (signed out at launch) must win over it.
  const clearedEarly = useRef(false);
  // The workout as of the last render, so a late restore can see changes made in the meantime.
  const latest = useRef(workout);

  const dispatch = useCallback((action: WorkoutAction) => {
    if (action.type === 'clear' && !restored.current) clearedEarly.current = true;
    baseDispatch(action);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        // The reducer returns the same object for an action that changes nothing, so a different one means a change.
        const changedEarly = latest.current !== emptyWorkout;
        if (clearedEarly.current || changedEarly) {
          // From here on, changes are saved by the effect below, even while these writes run.
          restored.current = true;
          if (clearedEarly.current) return AsyncStorage.removeItem(STORAGE_KEY);
          // Changes made before the saved workout was read win over it; keep them on the phone instead.
          if (latest.current.mode === 'live') return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(latest.current));
          return;
        }
        if (!saved) return;
        const parsed: unknown = JSON.parse(saved);
        if (looksLikeLiveWorkout(parsed)) baseDispatch({ type: 'restore', state: { ...emptyWorkout, ...parsed } });
      })
      .catch(() => {})
      .finally(() => {
        restored.current = true;
      });
  }, []);

  useEffect(() => {
    latest.current = workout;
    if (!restored.current) return; // don't overwrite the saved workout before it is read
    if (workout.mode !== 'live') return; // only the live workout is kept on the phone
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(workout)).catch(() => {});
  }, [workout]);

  return <WorkoutContext value={{ workout, session, dispatch }}>{children}</WorkoutContext>;
}

export function useWorkout(): WorkoutContextValue {
  const value = use(WorkoutContext);
  if (!value) throw new Error('useWorkout must be used inside <WorkoutProvider>');
  return value;
}
