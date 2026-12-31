import { describe, expect, it } from '@jest/globals';
import { NO_EXTRAS, type PlanSession, type Run } from '@hh/shared';

import { changedValues, emptyRunForm, formFromRun, offeredKind, readRunForm, startOf, type RunForm } from './run-form';

const now = new Date(2027, 0, 7, 18, 46, 20); // a Thursday
const form = (over: Partial<RunForm> = {}): RunForm => ({ ...emptyRunForm(null, 'mi'), ...over });
const typed = form({ distance: '5.1', minutes: '42', seconds: '20' });
const read = (it: RunForm, { before = null as Run | null, day = null as Date | null, unit = 'mi' as const } = {}) => {
  const result = readRunForm(it, unit, before, day, now);
  if (!result.ok) throw new Error(result.problem);
  return result;
};
const problem = (it: RunForm) => {
  const result = readRunForm(it, 'mi', null, null, now);
  return result.ok ? null : result.problem;
};
const planned = (over: Partial<PlanSession>): PlanSession => ({
  key: 'e',
  kind: 'run',
  name: 'Easy run',
  distance: 5,
  distance_unit: 'mi',
  exercises: [],
  ...over,
});
const imported: Run = {
  id: 'r',
  started_at: new Date(2027, 0, 7, 18, 4, 11).toISOString(),
  distance_m: 8214.33,
  seconds: 2540,
  kind: 'easy',
  effort: null,
  avg_hr: 152,
  max_hr: 171,
  climb_m: 26.4,
  indoor: false,
  splits: [{ meters: 1609.34, seconds: 500 }],
  split_unit: 'mi',
  note: null,
  source: 'health',
  edited: [],
  effort_skipped: false,
  apps: ['Apple Watch'],
};

describe('a run just finished', () => {
  it('started its own length ago, and that guess is not called typed', () => {
    const { values, edited } = read(typed);
    expect(values).toMatchObject({
      started_at: new Date(2027, 0, 7, 18, 4, 0).toISOString(),
      distance_m: 8207.65,
      seconds: 2540,
      kind: 'easy',
      effort: null,
      note: null,
      splits: [],
      split_unit: null,
      indoor: null,
    });
    expect(edited).toEqual(['distance_m', 'seconds']);
  });

  it('knows everything else that was filled in', () => {
    const start = new Date(2027, 0, 7, 12, 0);
    const { values, edited } = read(
      form({ ...typed, startedAt: start, kind: 'long', effort: 7, avgHr: '152', maxHr: '171', climb: '85', note: ' Windy ' }),
    );
    expect(values).toMatchObject({ started_at: start.toISOString(), kind: 'long', effort: 7, avg_hr: 152, max_hr: 171, climb_m: 25.9, note: 'Windy' });
    expect(edited).toEqual(['started_at', 'distance_m', 'seconds', 'kind', 'effort', 'avg_hr', 'max_hr', 'climb_m', 'note']);
  });
});

describe('startOf', () => {
  it('is at this clock time on a past day, less the length', () => {
    expect(startOf(typed, new Date(2027, 0, 5, 12), now)).toEqual(new Date(2027, 0, 5, 18, 3, 40));
  });

  it('is never before the past day began', () => {
    const early = new Date(2027, 0, 7, 0, 10);
    expect(startOf(typed, new Date(2027, 0, 5, 12), early)).toEqual(new Date(2027, 0, 5));
  });

  it('is the same as for no day when the day is today, and stays what was picked', () => {
    expect(startOf(typed, new Date(2027, 0, 7, 12), now)).toEqual(startOf(typed, null, now));
    const picked = new Date(2027, 0, 6, 7);
    expect(startOf(form({ startedAt: picked }), new Date(2027, 0, 5, 12), now)).toBe(picked);
  });
});

describe('a planned run', () => {
  it('fills in its distance and nothing else', () => {
    expect(emptyRunForm(planned({}), 'mi')).toEqual({ ...emptyRunForm(null, 'mi'), distance: '5' });
    expect(emptyRunForm(planned({ distance: 8, distance_unit: 'km' }), 'mi').distance).toBe('4.97');
    expect(emptyRunForm(planned({ distance: null }), 'mi')).toEqual(emptyRunForm(null, 'mi'));
  });
});

describe('a run of a dated plan', () => {
  it('has its kind and minutes, and the kind is not called typed', () => {
    const threshold = planned({ distance: null, extras: { ...NO_EXTRAS, run_kind: 'workout', minutes: 40 } });
    const offered = emptyRunForm(threshold, 'mi');
    expect(offered).toMatchObject({ distance: '', minutes: '40', kind: 'workout' });
    const result = readRunForm({ ...offered, distance: '5' }, 'mi', null, null, now, offeredKind(threshold));
    expect(result).toMatchObject({ ok: true, values: { kind: 'workout', seconds: 2400 }, edited: ['distance_m', 'seconds'] });
    expect(readRunForm({ ...offered, distance: '5', kind: 'easy' }, 'mi', null, null, now, offeredKind(threshold))).toMatchObject({
      edited: ['distance_m', 'seconds', 'kind'],
    });
  });
});

describe('editing', () => {
  it('leaves every number as it was when nothing changed, also one shown rounded', () => {
    const { source: _s, edited: _e, effort_skipped: _k, apps: _a, id: _i, ...values } = imported;
    for (const unit of ['mi', 'km'] as const) {
      const same = readRunForm(formFromRun(imported, unit), unit, imported, null, now);
      expect(same).toEqual({ ok: true, values, edited: [] });
    }
  });

  it('adds only what changed to what was edited before', () => {
    const before: Run = { ...imported, edited: ['note'], note: 'Windy' };
    const { values, edited } = read({ ...formFromRun(before, 'mi'), effort: 6, avgHr: '' }, { before });
    expect(edited).toEqual(['effort', 'avg_hr', 'note']);
    expect(values).toMatchObject({ effort: 6, avg_hr: null, max_hr: 171, distance_m: 8214.33, splits: imported.splits });
  });

  it('drops the splits when the distance or the time changes', () => {
    for (const change of [{ distance: '5' }, { minutes: '41' }]) {
      expect(read({ ...formFromRun(imported, 'mi'), ...change }, { before: imported }).values).toMatchObject({ splits: [], split_unit: null });
    }
    expect(read({ ...formFromRun(imported, 'mi'), note: 'Hot' }, { before: imported }).values.splits).toEqual(imported.splits);
  });

  it('shows hours only when there are any', () => {
    expect(formFromRun({ ...imported, seconds: 3725 }, 'mi')).toMatchObject({ hours: '1', minutes: '2', seconds: '5' });
    expect(formFromRun(imported, 'mi')).toMatchObject({ hours: '', minutes: '42', seconds: '20', distance: '5.1', climb: '87' });
  });
});

describe('changedValues', () => {
  it('is only what differs, so a change made elsewhere meanwhile is not undone', () => {
    const { values } = read({ ...formFromRun(imported, 'mi'), note: 'Hot' }, { before: imported });
    expect(changedValues(imported, values)).toEqual({ note: 'Hot' });
    expect(changedValues(imported, read(formFromRun(imported, 'mi'), { before: imported }).values)).toEqual({});
  });

  it('has the splits and their unit when a new distance drops them', () => {
    const { values } = read({ ...formFromRun(imported, 'mi'), distance: '5' }, { before: imported });
    expect(changedValues(imported, values)).toEqual({ distance_m: 8046.72, splits: [], split_unit: null });
  });
});

describe('what cannot be saved', () => {
  it.each([
    ['Enter a distance.', { distance: '' }],
    ['Enter a distance.', { distance: '0' }],
    ["A run can't be longer than 200 miles.", { distance: '201' }],
    ['Enter how long it took.', { minutes: '', seconds: '' }],
    ["A run can't be longer than 48 hours.", { hours: '49' }],
    ["That's in the future.", { startedAt: new Date(2027, 0, 7, 19) }],
    ['Heart rate should be between 30 and 250.', { avgHr: '20' }],
    ['Heart rate should be between 30 and 250.', { maxHr: '300' }],
    ["The highest heart rate can't be below the average.", { avgHr: '180', maxHr: '120' }],
    ['Check the climb.', { climb: '70000' }],
  ] as const)('%s', (said, change) => {
    expect(problem({ ...typed, ...change })).toBe(said);
  });

  it('takes more than 60 minutes in the minutes field', () => {
    expect(read({ ...typed, minutes: '94', seconds: '' }).values.seconds).toBe(94 * 60);
  });
});
