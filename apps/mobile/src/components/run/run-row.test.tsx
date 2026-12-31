import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Run } from '@hh/shared';
import { QueryClient, useQuery } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

const NOW = new Date(2027, 0, 7, 20);
const run: Run = {
  id: 'r',
  started_at: new Date(2027, 0, 7, 18, 4).toISOString(),
  distance_m: 8207.65,
  seconds: 2540,
  kind: 'easy',
  effort: null,
  avg_hr: null,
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
/** What the database holds. */
let mockRun = run;
const mockSave = jest.fn<(run: unknown, effort: number | null) => Promise<void>>();
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/runs', () => ({
  ...jest.requireActual<object>('@/lib/runs'),
  saveEffort: (one: unknown, effort: number | null) => mockSave(one, effort),
}));
type MockLink = { label: string; spokenLabel?: string; onPress: () => void };
jest.mock('@/components/workout/exercise-choices', () => ({ TextLink: ({ label, onPress }: MockLink) => <button aria-label={label} onClick={onPress} /> }));
jest.mock('@/components/chip', () => ({ Chip: ({ spokenLabel, onPress }: MockLink) => <button aria-label={spokenLabel} onClick={onPress} /> }));

const { router } = jest.requireMock<typeof import('expo-router')>('expo-router');
const { RunRow } = jest.requireActual<typeof import('./run-row')>('./run-row');

/** As on Today: the row draws what the list of runs holds. */
function List() {
  const runs = useQuery({ queryKey: ['runs', 'day', '2027-01-07'], queryFn: async () => [mockRun] });
  return runs.data?.map((one) => <RunRow key={one.id} run={one} plannedName="Threshold run" unit="mi" />);
}

let screen: Screen;
const open = async (saved = run) => {
  mockRun = saved;
  screen = await render(<List />, { client: new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }) });
};
beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['queueMicrotask', 'nextTick'] });
  mockSave.mockReset();
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('RunRow', () => {
  it('names the planned run, and opens', async () => {
    await open({ ...run, source: 'typed' });
    expect(text()).toBe('Threshold run6:04 PM · 5.1 mi · 42:20');
    await screen.press(button('Threshold run, 6:04 PM · 5.1 mi · 42:20'));
    expect(router.navigate).toHaveBeenLastCalledWith({ pathname: '/run', params: { id: 'r' } });
  });

  it('asks how hard an imported run was, and shows the answer at once', async () => {
    let done = () => {};
    mockSave.mockImplementation((_, effort) => new Promise((resolve) => (done = () => ((mockRun = { ...run, effort }), resolve()))));
    await open();
    expect(text()).toContain('How hard was it?');
    await screen.press(button('Effort 7 of 10'));
    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'r' }), 7);
    expect(text()).not.toContain('How hard was it?');
    done();
    await screen.wait(1);
    expect(text()).not.toContain('How hard was it?');
  });

  it('takes Skip as an answer', async () => {
    mockSave.mockImplementation(async () => void (mockRun = { ...run, effort_skipped: true }));
    await open();
    await screen.press(button('Skip'));
    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'r' }), null);
    expect(text()).not.toContain('How hard was it?');
  });

  it('asks again, and says why, when the answer could not be saved', async () => {
    mockSave.mockRejectedValue(new Error('offline'));
    await open();
    await screen.press(button('Skip'));
    expect(text()).toContain('How hard was it?');
    expect(text()).toContain('offline');
  });
});
