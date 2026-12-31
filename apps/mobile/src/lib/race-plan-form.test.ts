import { describe, expect, it } from '@jest/globals';
import { emptyWeek, type PlanSession, type TrainingPlan } from '@hh/shared';

import { emptyPlanForm, readPlanForm, type NewPlanForm } from './race-plan-form';

const today = '2026-12-31'; // a Thursday
const easy: PlanSession = { key: 'e', kind: 'run', name: 'Easy run', distance: 4, distance_unit: 'mi', exercises: [] };
const saved: TrainingPlan = { versions: [{ effective_from: '2026-12-01', days: emptyWeek().map((day, i) => (i === 0 ? [easy] : day)) }], changes: [] };
let n = 0;
const read = (change: Partial<NewPlanForm>) =>
  readPlanForm({ ...emptyPlanForm(today), name: ' Flying Pig ', ends_on: '2027-05-02', ...change }, saved, 'mi', today, () => `k${n++}`);

describe('readPlanForm', () => {
  it('fills every week with the weekly plan, and race day with the race', () => {
    const result = read({});
    if ('problem' in result) throw new Error(result.problem);
    const { days, ...plan } = result.plan;
    expect(plan).toEqual({ name: 'Flying Pig', race_date: '2027-05-02', race_m: 42_195, starts_on: today, ends_on: '2027-05-02' });
    expect(Object.keys(days)).toHaveLength(18); // 17 Mondays and the race
    expect(days['2027-05-02']).toMatchObject([{ name: 'Flying Pig', distance: 26.22, extras: { run_kind: 'race' } }]);
  });

  it('can be empty, without a race, or for another distance', () => {
    expect(read({ race: 'none', begin: 'empty' })).toMatchObject({ plan: { race_date: null, race_m: null, days: {} } });
    expect(read({ race: 'other', distance: '8', begin: 'empty' })).toMatchObject({ plan: { race_m: 12_874.75, days: { '2027-05-02': [{ distance: 8 }] } } });
  });

  it('says what is missing', () => {
    expect(read({ name: '' })).toEqual({ problem: 'Give the plan a name.' });
    expect(read({ race: 'other' })).toEqual({ problem: 'Enter the distance of the race.' });
    expect(read({ race: 'other', distance: '0.004' })).toEqual({ problem: 'Enter the distance of the race.' });
    expect(read({ ends_on: '2028-01-01' })).toEqual({ problem: 'A plan can be up to 30 weeks long. Start it later, or end it sooner.' });
  });

  it('starts as a plan of twelve weeks', () => {
    expect(emptyPlanForm(today)).toMatchObject({ starts_on: today, ends_on: '2027-03-24' });
  });
});
