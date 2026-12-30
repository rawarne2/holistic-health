import type { PlanSession, TrainingPlan } from '@hh/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { render, text, type Screen } from '@/test/render';

/** What the account and the phone hold. */
const mockDb = {
  madeAt: '',
  firstEntry: null as string | null,
  quiet: false,
  offline: false,
  targets: [] as object[],
  plan: { versions: [], changes: [] } as TrainingPlan,
  consent: null as string | null,
};
const mockPhone = new Map<string, string>();
const mockLooked = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockPhone.get(key) ?? null,
  setItem: async (key: string, value: string) => void mockPhone.set(key, value),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/ctx/session', () => ({ useSession: () => ({ session: { user: { id: 'me', created_at: mockDb.madeAt } } }) }));
jest.mock('@/lib/first-entry', () => ({
  firstEntryAt: async () => {
    mockLooked();
    if (mockDb.offline) throw new Error('No connection');
    return mockDb.firstEntry;
  },
}));
jest.mock('@/lib/quiet-hours', () => ({ inQuietHours: async () => mockDb.quiet }));
jest.mock('@/lib/targets', () => ({ targetsQuery: { queryKey: ['targets'], queryFn: async () => mockDb.targets } }));
jest.mock('@/lib/plan', () => ({ planQuery: { queryKey: ['plan'], queryFn: async () => mockDb.plan } }));
jest.mock('@/lib/ai-consent', () => ({ aiConsentQuery: { queryKey: ['ai-consent'], queryFn: async () => mockDb.consent } }));

const { router } = jest.requireMock<typeof import('expo-router')>('expo-router');
const { GettingStartedCard } = jest.requireActual<typeof import('./getting-started')>('./getting-started');
const { useGettingStarted } = jest.requireActual<typeof import('@/hooks/use-getting-started')>('@/hooks/use-getting-started');

const TODAY = '2026-12-30';
function Today() {
  const { steps, putAway } = useGettingStarted(TODAY, true);
  return steps && steps.length > 0 ? <GettingStartedCard steps={steps} onPutAway={putAway} /> : null;
}

const run: PlanSession = { key: 'run', kind: 'run', name: 'Easy run', distance: null, distance_unit: 'mi', exercises: [] };
const planned: TrainingPlan = { versions: [{ effective_from: TODAY, days: [[run], [], [], [], [], [], []] }], changes: [] };

let client: QueryClient;
let screen: Screen;
async function open() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  screen = await render(<Today />, { client });
}
async function press(words: RegExp) {
  await screen.press([...document.querySelectorAll('button')].find((b) => words.test(b.textContent ?? ''))!);
}
/** Closes the app and opens it again. */
async function reopen() {
  await screen.close();
  await open();
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 30, 9), doNotFake: ['queueMicrotask', 'nextTick'] });
  mockPhone.clear();
  mockLooked.mockClear();
  Object.assign(mockDb, {
    madeAt: new Date(2026, 11, 30, 8).toISOString(),
    firstEntry: null,
    quiet: false,
    offline: false,
    targets: [],
    plan: { versions: [], changes: [] },
    consent: null,
  });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('Getting started', () => {
  it('leads a new person to the three screens', async () => {
    await open();
    await press(/Set your daily targets/);
    expect(router.navigate).toHaveBeenLastCalledWith('/targets');
    await press(/Plan your week/);
    expect(router.navigate).toHaveBeenLastCalledWith('/weekly-plan');
    await press(/Meet the coach/);
    expect(router.navigate).toHaveBeenLastCalledWith('/coach');
  });

  it('never shows to an older account, and looks nothing up for it', async () => {
    mockDb.madeAt = new Date(2026, 10, 12).toISOString();
    await open();
    expect(text()).toBe('');
    expect(mockLooked).not.toHaveBeenCalled();
  });

  it('never shows to someone with entries from more than three days ago', async () => {
    mockDb.firstEntry = new Date(2026, 11, 20).toISOString();
    await open();
    expect(text()).toBe('');
  });

  it('stays away for good after Not now', async () => {
    await open();
    await press(/Not now/);
    expect(text()).toBe('');
    mockLooked.mockClear();
    await reopen();
    expect(text()).toBe('');
    expect(mockLooked).not.toHaveBeenCalled();
  });

  it('goes when all is done, and does not come back when targets are removed', async () => {
    Object.assign(mockDb, { targets: [{}], plan: planned, consent: 'allowed' });
    await open();
    expect(text()).toBe('');
    mockDb.targets = [];
    await reopen();
    expect(text()).toBe('');
  });

  it('leaves the targets out in the quiet hours', async () => {
    mockDb.quiet = true;
    await open();
    expect(text()).not.toContain('targets');
    expect(text()).toContain('Plan your week');
  });

  it('takes the targets off a card already open when the quiet hours start', async () => {
    await open();
    expect(text()).toContain('Set your daily targets');
    mockDb.quiet = true;
    void client.resetQueries({ queryKey: ['getting-started'] });
    await screen.wait(1);
    expect(text()).not.toContain('targets');
  });

  it('shows nothing when it cannot tell, and forgets nothing', async () => {
    mockDb.offline = true;
    await open();
    expect(text()).toBe('');
    mockDb.offline = false;
    await reopen();
    expect(text()).toContain('Getting started');
  });
});
