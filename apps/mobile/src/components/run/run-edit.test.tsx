import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { emptyWeek, type PlanSession, type Run, type RunField, type RunValues } from '@hh/shared';
import { QueryClient } from '@tanstack/react-query';

import { button, field, render, text, type Screen } from '@/test/render';

const mockAdd = jest.fn<(id: string, values: RunValues, edited: RunField[]) => Promise<void>>();
const mockChange = jest.fn<(id: string, change: Partial<RunValues>, edited: RunField[]) => Promise<void>>();
const mockBack = jest.fn();
/** What the screen is opened with, and what the database holds. */
let mockParams: { id?: string; date?: string; plannedKey?: string } = {};
let mockToday: Run[] = [];
let mockSaved: Run | null = null;

Object.assign(jest.requireMock<object>('expo-router'), { useLocalSearchParams: () => mockParams, router: { back: () => mockBack() } });
Object.assign(jest.requireMock<{ AccessibilityInfo: object }>('react-native').AccessibilityInfo, { announceForAccessibility: () => undefined });
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/hooks/use-distance-unit', () => ({ useDistanceUnit: () => 'mi' }));
jest.mock('@/hooks/use-select-on-focus', () => ({ useSelectOnFocus: () => ({ ref: null, cancel: () => undefined, select: () => undefined }) }));
type MockLink = { label: string; spokenLabel?: string; onPress: () => void };
jest.mock('@/components/workout/exercise-choices', () => ({ TextLink: ({ label, onPress }: MockLink) => <button aria-label={label} onClick={onPress} /> }));
jest.mock('@/components/chip', () => ({ Chip: ({ label, spokenLabel, onPress }: MockLink) => <button aria-label={spokenLabel ?? label} onClick={onPress} /> }));
jest.mock('@/components/time-row', () => ({ TimeRow: ({ label, value }: { label: string; value: string }) => <p>{`${label} ${value}`}</p> }));
jest.mock('@/lib/plan', () => ({ planQuery: { queryKey: ['plan'], queryFn: async () => mockPlan } }));
jest.mock('@/lib/runs', () => ({
  ...jest.requireActual<object>('@/lib/runs'),
  newRunId: () => 'new-id',
  addRun: (...sent: Parameters<typeof mockAdd>) => mockAdd(...sent),
  changeRun: (...sent: Parameters<typeof mockChange>) => mockChange(...sent),
  dayRunsQuery: () => ({ queryKey: ['runs', 'day'], queryFn: async () => mockToday }),
  runQuery: () => ({ queryKey: ['runs', 'one'], queryFn: async () => mockSaved }),
}));

const planned = (key: string, name: string, distance: number): PlanSession => ({ key, kind: 'run', name, distance, distance_unit: 'mi', exercises: [] });
/** Two runs every Wednesday. */
const mockPlan = {
  versions: [{ effective_from: '2026-12-01', days: emptyWeek().map((day, i) => (i === 2 ? [planned('easy', 'Easy run', 5), planned('shake', 'Shakeout', 2)] : day)) }],
  changes: [],
};
const WEDNESDAY = '2026-12-30';
const run: Run = {
  id: 'r',
  started_at: new Date(2026, 11, 30, 12, 0, 11).toISOString(),
  distance_m: 8214.33,
  seconds: 2540,
  kind: 'easy',
  effort: null,
  avg_hr: 152,
  max_hr: null,
  climb_m: null,
  indoor: null,
  splits: [],
  split_unit: null,
  note: null,
  source: 'health',
  edited: [],
  effort_skipped: false,
  apps: ['Apple Watch'],
};
const RunEditScreen = jest.requireActual<typeof import('@/app/run-edit')>('@/app/run-edit').default;

let screen: Screen;
let client: QueryClient;
const open = async (params: typeof mockParams = {}) => {
  mockParams = params;
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  screen = await render(<RunEditScreen />, { client });
};
const distance = () => field('Distance in miles')?.value;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 30, 18, 46), doNotFake: ['queueMicrotask', 'nextTick'] });
  mockAdd.mockReset().mockResolvedValue(undefined);
  mockChange.mockReset().mockResolvedValue(undefined);
  mockBack.mockReset();
  mockToday = [];
  mockSaved = null;
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('a new run', () => {
  it('has the distance of the planned run it was opened for', async () => {
    await open({ date: WEDNESDAY, plannedKey: 'shake' });
    expect(text()).toContain('Planned: Shakeout · 2 mi');
    expect(distance()).toBe('2');
  });

  it('otherwise has that of the first planned run without one, and none when all have theirs', async () => {
    await open();
    expect(distance()).toBe('5');
    await screen.close();
    mockToday = [{ ...run, distance_m: 8046.72 }];
    await open();
    expect(distance()).toBe('2');
    await screen.close();
    mockToday = [{ ...run, distance_m: 8046.72 }, { ...run, id: 's', distance_m: 3218.69 }];
    await open();
    expect(distance()).toBe('');
  });

  it('still knows the planned run it was opened for while a run is being deleted', async () => {
    mockToday = [{ ...run, distance_m: 8046.72 }];
    await open({ date: WEDNESDAY, plannedKey: 'easy' });
    expect(distance()).toBe('5');
  });

  it('keeps its real start when it is saved after midnight', async () => {
    jest.setSystemTime(new Date(2026, 11, 30, 23, 55));
    await open({ date: WEDNESDAY });
    await screen.type('Minutes', '30');
    jest.setSystemTime(new Date(2026, 11, 31, 0, 5));
    await screen.press(button('Save'));
    expect(mockAdd.mock.calls[0]![1].started_at).toBe(new Date(2026, 11, 30, 23, 35).toISOString());
  });

  it('is saved once by a quick double tap, then closes', async () => {
    let done = () => {};
    mockAdd.mockImplementation(() => new Promise((resolve) => (done = resolve)));
    await open();
    await screen.type('Minutes', '42');
    const save = button('Save');
    await screen.press(save);
    save.click();
    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(mockBack).not.toHaveBeenCalled();
    done();
    await screen.wait(1);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('says what is missing, and what went wrong, and can be saved again as the same run', async () => {
    await open();
    await screen.press(button('Save'));
    expect(text()).toContain('Enter how long it took.');
    expect(mockAdd).not.toHaveBeenCalled();
    mockAdd.mockRejectedValueOnce(new Error('offline'));
    await screen.type('Minutes', '42');
    await screen.press(button('Save'));
    expect(text()).toContain('offline');
    await screen.press(button('Save'));
    expect(mockAdd.mock.calls.map(([id]) => id)).toEqual(['new-id', 'new-id']);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});

describe('a saved run', () => {
  it('sends only what was changed, also when the run changed behind the form', async () => {
    mockSaved = run;
    await open({ id: 'r' });
    expect(distance()).toBe('5.1');
    mockSaved = { ...run, max_hr: 171, distance_m: 9000 };
    await client.invalidateQueries({ queryKey: ['runs'] });
    await screen.wait(1);
    expect(distance()).toBe('5.1');
    await screen.press(button('Effort 7 of 10'));
    await screen.press(button('Save'));
    expect(mockChange).toHaveBeenCalledWith('r', { effort: 7 }, ['effort']);
  });

  it('says when it is gone', async () => {
    await open({ id: 'r' });
    expect(text()).toContain('This run is no longer there.');
  });
});
