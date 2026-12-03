import type { WorkoutAction, WorkoutState } from '@hh/shared';

type EditBridge = {
  dispatch: (action: WorkoutAction) => void;
  getState: () => WorkoutState;
};

// The add-exercise modal is a sibling route, not a child of the edit screen, so it cannot
// read that screen's state through context. The edit screen registers while it is open.
let bridge: EditBridge | null = null;

export function registerEditWorkout(next: EditBridge | null) {
  bridge = next;
}

export function editWorkout(): EditBridge | null {
  return bridge;
}
