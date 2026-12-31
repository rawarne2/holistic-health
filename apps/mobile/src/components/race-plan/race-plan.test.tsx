import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { NO_EXTRAS, type PlanSession, type Run, type TrainingPlan } from '@hh/shared';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

type AlertButton = { text: string; onPress?: () => void };
const mockAlert = jest.fn<(title: string, message: string | undefined, buttons: AlertButton[]) => void>();
Object.assign(jest.requireMock<object>('react-native'), { Alert: { alert: mockAlert } });
Object.assign(jest.requireMock<{ AccessibilityInfo: object }>('react-native').AccessibilityInfo, { announceForAccessibility: () => undefined });
const mockRouter = { back: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
Object.assign(jest.requireMock<object>('expo-router'), { router: mockRouter });
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/hooks/use-distance-unit', () => ({ useDistanceUnit: () => 'mi' }));
jest.mock('@/hooks/use-select-on-focus', () => ({ useSelectOnFocus: () => ({ ref: null, cancel: () => undefined, select: () => undefined }) }));
type MockLink = { label: string; onPress: () => void };
jest.mock('@/components/workout/exercise-choices', () => ({ TextLink: ({ label, onPress }: MockLink) => <button aria-label={label} onClick={onPress} /> }));
jest.mock('@/components/chip', () => ({ Chip: ({ label, onPress }: MockLink) => <button aria-label={label} onClick={onPress} /> }));
let mockPlan: TrainingPlan;
jest.mock('@/lib/plan', () => ({ planQuery: { queryKey: ['plan'], queryFn: async () => mockPlan } }));
jest.mock('@/lib/runs', () => ({ runsBetween: async () => [{ started_at: new Date(2027, 0, 5, 23, 50).toISOString(), distance_m: 4828.03 }] as Run[] }));
const mockStart = jest.fn<(plan: { name: string; days: object }) => Promise<string>>();
const mockSaveDay = jest.fn<(id: string, date: string, sessions: PlanSession[]) => Promise<void>>();
let mockParams: { date?: string } = {};
const mockEnd = jest.fn<(id: string, on: string) => Promise<void>>();
jest.mock('@/lib/race-plan', () => ({
  newSessionKey: () => 'k',
  startRacePlan: (plan: { name: string; days: object }) => mockStart(plan),
  endRacePlan: (id: string, on: string) => mockEnd(id, on),
  saveRacePlanDay: (id: string, date: string, sessions: PlanSession[]) => mockSaveDay(id, date, sessions),
}));
jest.mock('@/ctx/workout', () => ({ newWorkoutKey: () => 'new-key' }));
jest.mock('@/lib/targets', () => ({ unitsQuery: { queryKey: ['units'], queryFn: async () => 'imperial' } }));
jest.mock('@/lib/workouts', () => ({ recentWorkouts: async () => [] }));
Object.assign(jest.requireMock<object>('react-native'), { BackHandler: { addEventListener: () => ({ remove: () => undefined }) } });
Object.assign(jest.requireMock<object>('expo-router'), { Stack: { Screen: () => null }, useLocalSearchParams: () => mockParams });

const RacePlanScreen = jest.requireActual<typeof import('@/app/race-plan')>('@/app/race-plan').default;
const PlanDayScreen = jest.requireActual<typeof import('@/app/plan-day')>('@/app/plan-day').default;
const NewRacePlanScreen = jest.requireActual<typeof import('@/app/race-plan-new')>('@/app/race-plan-new').default;

const run = (key: string, distance: number): PlanSession => ({ key, kind: 'run', name: 'Easy run', distance, distance_unit: 'mi', exercises: [], extras: { ...NO_EXTRAS, effort_low: 2, effort_high: 4 } });
// Three weeks from Monday, January 4, 2027. Today is Wednesday the 13th, in the second.
const race = {
  id: 'r', name: 'City 10K', race_date: '2027-01-24', race_m: 10_000, starts_on: '2027-01-04', ends_on: '2027-01-24', ended_on: null,
  days: { '2027-01-05': [run('a', 4)], '2027-01-12': [run('b', 5)], '2027-01-14': [run('c', 6)], '2027-01-24': [run('z', 6.21)] },
};
const labels = () => [...document.querySelectorAll('button')].map((found) => found.getAttribute('aria-label'));

let screen: Screen;
const open = async (element: React.ReactNode) => {
  screen = await render(element, { client: new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }) });
};
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 0, 13, 12), doNotFake: ['queueMicrotask', 'nextTick'] });
  mockPlan = { versions: [], changes: [], races: [race] };
  mockStart.mockReset().mockResolvedValue('new');
  mockEnd.mockReset().mockResolvedValue(undefined);
  mockSaveDay.mockReset().mockResolvedValue(undefined);
  mockAlert.mockReset();
  Object.values(mockRouter).forEach((mock) => mock.mockReset());
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('the plan week by week', () => {
  it('opens on this week, with what was run of what is planned, and the others closed', async () => {
    await open(<RacePlanScreen />);
    expect(text()).toContain('City 10KSun, Jan 24 · 11 days to go');
    expect(labels()).toEqual(expect.arrayContaining(['Jan 4 – 10, 3 of 4 mi', 'This week, 0 of 11 mi', 'Jan 18 – 24, 6.21 mi']));
    expect(text()).toContain('Tue, Jan 12Easy run · 5 mi · Effort 2 to 4 of 10');
    expect(text()).toContain('Wed, Jan 13 · TodayNothing planned');
    expect(text()).not.toContain('Tue, Jan 5');
  });

  it('opens another week, and only a day that is not over', async () => {
    await open(<RacePlanScreen />);
    await screen.press(button('Jan 4 – 10, 3 of 4 mi'));
    expect(text()).toContain('Tue, Jan 5Easy run · 4 mi');
    expect(labels().filter((label) => label?.startsWith('Tue'))).toEqual([]);
    await screen.press(button('Thu, Jan 14, Easy run · 6 mi · Effort 2 to 4 of 10'));
    expect(mockRouter.navigate).toHaveBeenCalledWith({ pathname: '/plan-day', params: { date: '2027-01-14' } });
    await screen.press(button('This week, 0 of 11 mi'));
    expect(text()).not.toContain('Thu, Jan 14');
  });

  it('says where a moved or skipped run went', async () => {
    mockPlan = { ...mockPlan, changes: [{ date: '2027-01-14', session_key: 'c', moved_to: '2027-01-15' }, { date: '2027-01-12', session_key: 'b', moved_to: null }] };
    await open(<RacePlanScreen />);
    expect(text()).toContain('Thu, Jan 14Easy run moved to Fri, Jan 15Fri, Jan 15Easy run · 6 mi');
    expect(text()).toContain('Tue, Jan 12Easy run skipped');
  });

  it('ends only after asking, from today', async () => {
    await open(<RacePlanScreen />);
    await screen.press(button('End plan'));
    expect(mockEnd).not.toHaveBeenCalled();
    const [title, , buttons] = mockAlert.mock.calls[0]!;
    expect(title).toBe('End City 10K?');
    buttons.find(({ text: label }) => label === 'End plan')!.onPress!();
    await screen.wait(1);
    expect(mockEnd).toHaveBeenCalledWith('r', '2027-01-13');
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('says when none runs', async () => {
    mockPlan = { versions: [], changes: [], races: [] };
    await open(<RacePlanScreen />);
    expect(text()).toContain('No plan is running.');
  });
});

describe('a day of the plan', () => {
  it('is saved for its date alone, with what the form does not show', async () => {
    mockParams = { date: '2027-01-14' };
    mockPlan.races![0].days['2027-01-14'][0].extras!.reason = 'Easy week';
    await open(<PlanDayScreen />);
    expect(text()).toContain('Thu, Jan 14');
    await screen.type('Effort to', '5');
    await screen.press(button('Save'));
    expect(mockSaveDay).toHaveBeenCalledWith('r', '2027-01-14', [expect.objectContaining({ key: 'c', distance: 6, extras: expect.objectContaining({ effort_low: 2, effort_high: 5, reason: 'Easy week' }) })]);
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('is not changed once it is over, and what was typed stays on screen', async () => {
    mockParams = { date: '2027-01-14' };
    jest.setSystemTime(new Date(2027, 0, 14, 23, 58));
    await open(<PlanDayScreen />);
    await screen.type('Effort to', '5');
    jest.setSystemTime(new Date(2027, 0, 15, 0, 2));
    await screen.press(button('Save'));
    expect(mockSaveDay).not.toHaveBeenCalled();
    expect(text()).toContain('This day is over');
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Effort to"]')?.value).toBe('5');
  });

  it('cannot be opened when it is past, or when no dated plan has it', async () => {
    for (const date of ['2027-01-12', '2027-03-01']) {
      mockParams = { date };
      await open(<PlanDayScreen />);
      expect(text()).toContain("This day can't be changed");
      await screen.close();
    }
    await open(<PlanDayScreen />);
  });
});

describe('a new plan', () => {
  it('starts once, also after a double tap', async () => {
    mockPlan = { versions: [], changes: [], races: [] };
    await open(<NewRacePlanScreen />);
    await screen.press(button('Start this plan'));
    expect(text()).toContain('Give the plan a name.');
    await screen.type('Name', 'Spring race');
    const start = button('Start this plan');
    start.click();
    await screen.press(start);
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockStart.mock.calls[0]![0]).toMatchObject({ name: 'Spring race', starts_on: '2027-01-13', race_m: 42_195 });
    expect(mockRouter.replace).toHaveBeenCalledWith('/race-plan');
  });

  it('finds the plan when only the answer was lost', async () => {
    mockPlan = { versions: [], changes: [], races: [] };
    mockStart.mockImplementation(async () => {
      mockPlan = { versions: [], changes: [], races: [race] };
      throw new Error('offline');
    });
    await open(<NewRacePlanScreen />);
    await screen.type('Name', 'City 10K');
    await screen.press(button('Start this plan'));
    expect(labels()).toContain('Open City 10K');
  });

  it('asks to end the one that runs first', async () => {
    await open(<NewRacePlanScreen />);
    expect(text()).toContain('End City 10K first.');
    expect(labels()).not.toContain('Start this plan');
  });
});
