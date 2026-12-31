import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Run } from '@hh/shared';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

type AlertButton = { text: string; onPress?: () => void };
const mockAlert = jest.fn<(title: string, message: string | undefined, buttons: AlertButton[]) => void>();
Object.assign(jest.requireMock<object>('react-native'), { Alert: { alert: mockAlert } });

const { RunDetails } = jest.requireActual<typeof import('./run-details')>('./run-details');

const plain: Run = {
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
  source: 'typed',
  edited: [],
  effort_skipped: false,
  apps: [],
};
const mockDelete = jest.fn();
let screen: Screen;
const open = async (run: Run, plannedName: string | null = null) => {
  screen = await render(<RunDetails run={run} plannedName={plannedName} unit="mi" busy={false} onEdit={() => undefined} onDelete={mockDelete} />, {
    client: new QueryClient(),
  });
};
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 0, 8), doNotFake: ['queueMicrotask', 'nextTick'] });
  mockAlert.mockReset();
  mockDelete.mockReset();
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('RunDetails', () => {
  it('shows only what the run holds', async () => {
    await open(plain);
    expect(text()).toBe('Thu, Jan 7 · 6:04 PMEasy runDistance5.1 miTime42:20Pace8:18 /miTyped in');
  });

  it('shows everything it holds', async () => {
    await open(
      {
        ...plain,
        effort: 7,
        avg_hr: 152,
        max_hr: 171,
        climb_m: 26,
        indoor: true,
        note: 'Windy',
        splits: [{ meters: 1609.34, seconds: 532 }, { meters: 1609.34, seconds: 469 }, { meters: 160.9, seconds: 50 }],
        split_unit: 'mi',
        source: 'health',
        apps: ['Apple Watch', 'Strava'],
      },
      'Threshold run',
    );
    const shown = text();
    for (const part of [
      'Threshold run',
      'Planned',
      'Heart rate152 average, 171 highest',
      'Climb+85 ft',
      'Effort7 of 10',
      'WhereIndoors',
      'NoteWindy',
      'Mile 18:52',
      'Mile 27:49',
      'Last 0.1 mi0:50',
      'From Apple Watch and Strava',
    ]) {
      expect(shown).toContain(part);
    }
  });

  it('asks before deleting', async () => {
    await open(plain);
    await screen.press(button('Delete'));
    expect(mockDelete).not.toHaveBeenCalled();
    const [title, , buttons] = mockAlert.mock.calls[0]!;
    expect(title).toBe('Delete this run?');
    buttons.find(({ text: label }) => label === 'Delete')!.onPress!();
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });
});
