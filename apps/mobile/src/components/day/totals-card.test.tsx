import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { render, text, type Screen } from '@/test/render';

let mockQuiet = false;
jest.mock('@/lib/quiet-hours', () => ({ inQuietHours: async () => mockQuiet }));

const { TotalsCard } = jest.requireActual<typeof import('./totals-card')>('./totals-card');

const TOTALS = { kcal: 500, protein_g: 30, carbs_g: 50, fat_g: 20, fiber_g: null, sodium_mg: null };

let screen: Screen;
beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

it.each([
  [false, true],
  [true, false],
])('in quiet hours: %s, offers to set daily targets: %s', async (quiet, offered) => {
  mockQuiet = quiet;
  screen = await render(<TotalsCard totals={TOTALS} target={null} onSetTargets={() => {}} />, { client: new QueryClient() });
  expect(text()).toContain('kcal eaten');
  expect(text().includes('Set daily targets')).toBe(offered);
});
