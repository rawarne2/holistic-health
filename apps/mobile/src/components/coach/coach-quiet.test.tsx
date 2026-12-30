import type { CoachMessage } from '@hh/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { render, text, type Screen } from '@/test/render';

let mockRows: CoachMessage[] = [];
/** Null when it cannot be told. */
let mockQuiet: boolean | null = false;
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/ai-consent', () => ({ aiConsentQuery: { queryKey: ['ai-consent'], queryFn: async () => 'allowed' } }));
jest.mock('@/lib/coach', () => ({ coachQuery: { queryKey: ['coach'], queryFn: async () => mockRows } }));
jest.mock('@/lib/quiet-hours', () => ({
  inQuietHours: async () => {
    if (mockQuiet === null) throw new Error('offline');
    return mockQuiet;
  },
}));
jest.mock('@/ctx/earlier', () => ({ useEarlier: () => ({ checkQuiet: async () => undefined }) }));
jest.mock('@/components/coach/message-list', () => ({ MessageList: () => null }));
jest.mock('@/components/coach/composer', () => ({ Composer: () => null }));
jest.mock('@/components/tray-bar', () => ({ useTrayBarBottom: () => 0 }));
jest.mock('@/components/workout/workout-bar', () => ({ WorkoutBar: () => null, useWorkoutBarSpace: () => 0 }));

const { default: CoachScreen } = jest.requireActual<typeof import('@/app/(tabs)/coach')>('@/app/(tabs)/coach');
const { useQuietHours } = jest.requireActual<typeof import('@/hooks/use-quiet-hours')>('@/hooks/use-quiet-hours');

const NOW = new Date(2026, 11, 30, 19);
const AT = NOW.toISOString();
const row = (over: Partial<CoachMessage>): CoachMessage => ({
  id: 'question',
  role: 'user',
  content: 'Hello',
  status: 'done',
  reply_to: null,
  safety: null,
  created_at: AT,
  updated_at: AT,
  ...over,
});
const reply = (over: Partial<CoachMessage>) => row({ id: 'reply', role: 'coach', reply_to: 'question', ...over });

/** What the other tabs know: a check-in question, a weekly suggestion, the first steps, and that weight may be shown. */
const OTHERS = [['meals', 'check-in', '2026-12-30'], ['target-suggestion', '2026-12-21'], ['getting-started', 'me', '2026-12-30'], ['quiet-hours']];

let screen: Screen;
let client: QueryClient;
beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['queueMicrotask', 'nextTick'] });
  mockRows = [reply({ content: '', status: 'pending' }), row({})];
  mockQuiet = false;
  client = new QueryClient();
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('a reply that arrives while another tab is open', () => {
  beforeEach(async () => {
    screen = await render(<CoachScreen />, { client });
    await screen.focus(false);
    for (const queryKey of OTHERS) client.setQueryData(queryKey, {});
  });

  it('drops what the other tabs ask, suggest or show when it is a safety reply', async () => {
    mockRows = [reply({ content: 'Fixed reply', safety: 'eating_concern' }), row({})];
    await screen.wait(5000);
    expect(OTHERS.map((queryKey) => client.getQueryData(queryKey))).toEqual(OTHERS.map(() => undefined));
  });

  it('leaves them alone when it is an ordinary reply', async () => {
    mockRows = [reply({ content: 'Ordinary reply' }), row({})];
    await screen.wait(5000);
    expect(OTHERS.map((queryKey) => client.getQueryData(queryKey))).toEqual(OTHERS.map(() => ({})));
  });

  it('is read out on coming back to the coach, not over the other tab', async () => {
    mockRows = [reply({ content: 'Ordinary reply' }), row({})];
    await screen.wait(5000);
    expect(screen.announced).toEqual([]);
    await screen.focus(true);
    expect(screen.announced).toEqual(['Coach: Ordinary reply']);
  });
});

describe('useQuietHours', () => {
  const Weight = () => {
    const quiet = useQuietHours();
    return <>{quiet === null ? 'unknown' : quiet ? 'hidden' : 'shown'}</>;
  };

  it('hides weight on a screen already open when the quiet hours start', async () => {
    screen = await render(<Weight />, { client });
    expect(text()).toBe('shown');
    mockQuiet = true;
    await screen.wait(1000);
    void client.resetQueries({ queryKey: ['quiet-hours'] });
    await screen.wait(1);
    expect(text()).toBe('hidden');
  });

  it('hides weight when it cannot tell', async () => {
    mockQuiet = null;
    screen = await render(<Weight />, { client });
    expect(text()).toBe('hidden');
  });

  it('asks again on every visit, and shows nothing until it knows', async () => {
    screen = await render(<Weight />, { client });
    await screen.focus(false);
    expect(text()).toBe('unknown');
    mockQuiet = true;
    await screen.focus(true);
    expect(text()).toBe('hidden');
  });
});
