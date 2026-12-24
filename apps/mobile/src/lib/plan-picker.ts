import type { Exercise } from '@hh/shared';

type PlanPicker = (exercise: Exercise) => void;

// As in edit-workout.ts: the add-exercise modal is a sibling route, so the plan day screen registers here
// what to do with the exercise picked.
let picker: PlanPicker | null = null;

export function registerPlanPicker(fn: PlanPicker | null) {
  picker = fn;
}

export function planPicker(): PlanPicker | null {
  return picker;
}
