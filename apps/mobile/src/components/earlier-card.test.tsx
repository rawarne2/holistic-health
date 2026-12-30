import { emptyTray, type TrayAction, type TrayState } from '@hh/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

const mockQuiet = jest.fn<() => Promise<boolean>>();
const mockDispatch = jest.fn<(action: TrayAction) => void>();
let mockTray: TrayState = emptyTray;
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async () => null, setItem: async () => undefined },
}));
/** The entry before the new one was breakfast. */
jest.mock('@/lib/meals', () => ({ entryBefore: async () => new Date(2026, 11, 30, 8).toISOString() }));
jest.mock('@/lib/quiet-hours', () => ({ inQuietHours: () => mockQuiet() }));
jest.mock('@/ctx/tray', () => ({ useTray: () => ({ tray: mockTray, dispatch: mockDispatch }) }));
jest.mock('@/components/tray-bar', () => ({ useTrayBarBottom: () => 0 }));

const { EarlierCard } = jest.requireActual<typeof import('./earlier-card')>('./earlier-card');
const { EarlierProvider, useEarlier } = jest.requireActual<typeof import('@/ctx/earlier')>('@/ctx/earlier');

const TITLE = 'Anything else from earlier?';
const DINNER = new Date(2026, 11, 30, 19);

/** Stands in for the tray saving a meal, and the coach giving a fixed safety reply. */
function Others() {
  const { offer, checkQuiet } = useEarlier();
  return (
    <>
      <button aria-label="save dinner" onClick={() => void offer({ id: 'dinner', eatenAt: DINNER })} />
      <button aria-label="safety reply" onClick={() => void checkQuiet()} />
    </>
  );
}

let screen: Screen;
beforeEach(async () => {
  jest.useFakeTimers({ now: DINNER, doNotFake: ['queueMicrotask', 'nextTick'] });
  mockQuiet.mockReset().mockResolvedValue(false);
  mockTray = emptyTray;
  screen = await render(
    <EarlierProvider>
      <Others />
      <EarlierCard />
    </EarlierProvider>,
    { client: new QueryClient() },
  );
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('EarlierCard', () => {
  it('asks after a long gap, and goes when answered', async () => {
    await screen.press(button('save dinner'));
    expect(text()).toContain(TITLE);
    await screen.press(button("No, that's all"));
    expect(text()).toBe('');
  });

  it('is read out on the screen in front, once', async () => {
    await screen.focus(false);
    await screen.press(button('save dinner'));
    // The same card is on Today and on Food: the one behind stays silent.
    expect(screen.announced).toEqual([]);
    await screen.focus(true);
    await screen.focus(false);
    await screen.focus(true);
    expect(screen.announced).toEqual([TITLE]);
  });

  it('is gone the next day', async () => {
    await screen.press(button('save dinner'));
    jest.setSystemTime(new Date(2026, 11, 31, 8));
    await screen.appState('active');
    expect(text()).toBe('');
  });

  it('goes away when the quiet hours start, or when that cannot be told', async () => {
    await screen.press(button('save dinner'));
    await screen.press(button('safety reply'));
    expect(text()).toContain(TITLE);
    mockQuiet.mockRejectedValueOnce(new Error('No connection'));
    await screen.press(button('safety reply'));
    expect(text()).toBe('');

    await screen.press(button('save dinner'));
    expect(text()).toContain(TITLE);
    mockQuiet.mockResolvedValue(true);
    await screen.press(button('safety reply'));
    expect(text()).toBe('');
  });
});
