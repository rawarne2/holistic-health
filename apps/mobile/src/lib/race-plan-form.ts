import {
  addDaysToKey,
  currentWeek,
  newRacePlanDays,
  parseDistance,
  racePlanProblem,
  type DistanceUnit,
  type TrainingPlan,
} from '@hh/shared';

import type { NewRacePlan } from '@/lib/race-plan';

export const RACES = [
  { id: '5k', label: '5K', meters: 5000 },
  { id: '10k', label: '10K', meters: 10_000 },
  { id: 'half', label: 'Half marathon', meters: 21_097.5 },
  { id: 'marathon', label: 'Marathon', meters: 42_195 },
] as const;
export type RaceId = (typeof RACES)[number]['id'] | 'other' | 'none';

/** A new plan as it is filled in. The days are keys, "2027-05-02". */
export type NewPlanForm = {
  name: string;
  race: RaceId;
  /** The distance of another race, as typed. */
  distance: string;
  starts_on: string;
  /** Race day, or the last day of a plan without a race. */
  ends_on: string;
  begin: 'week' | 'empty';
};

const USUAL_WEEKS = 12;

export const emptyPlanForm = (today: string): NewPlanForm => ({
  name: '',
  race: 'marathon',
  distance: '',
  starts_on: today,
  ends_on: addDaysToKey(today, USUAL_WEEKS * 7 - 1),
  begin: 'week',
});

type Read = { plan: NewRacePlan } | { problem: string };

/** The plan a form describes, with every day filled in, or the first reason it cannot be started. */
export function readPlanForm(form: NewPlanForm, saved: TrainingPlan, unit: DistanceUnit, today: string, newKey: () => string): Read {
  const { starts_on, ends_on } = form;
  const name = form.name.trim();
  const meters = form.race === 'none' ? null : form.race === 'other' ? parseDistance(form.distance, unit) : RACES.find(({ id }) => id === form.race)!.meters;
  const race_date = form.race === 'none' ? null : ends_on;
  const problem = racePlanProblem({ name, starts_on, ends_on, race_date }, today);
  if (problem) return { problem };
  // A session keeps two decimals, so less than that would be no distance at all.
  if (form.race === 'other' && (meters === null || meters < 100)) return { problem: 'Enter the distance of the race.' };
  const days = newRacePlanDays({
    starts_on,
    ends_on,
    race: meters === null ? null : { name, date: ends_on, meters, unit },
    week: form.begin === 'week' ? currentWeek(saved) : null,
    newKey,
  });
  return { plan: { name, race_date, race_m: meters, starts_on, ends_on, days } };
}
