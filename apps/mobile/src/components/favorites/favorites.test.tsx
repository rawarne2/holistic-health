import type { TrayAction } from '@hh/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';
import { type ReactElement, type ReactNode } from 'react';

import { button, render, text, type Screen } from '@/test/render';

type AlertButton = { text: string; onPress?: () => void };
const mockAlert = jest.fn<(title: string, message?: string, buttons?: AlertButton[]) => void>();

// What these screens use of React Native besides what every test has.
Object.assign(jest.requireMock<object>('react-native'), {
  Alert: { alert: mockAlert },
  Pressable: ({ children, onPress }: { children: ReactNode | ((state: { pressed: boolean }) => ReactNode); onPress: () => void }) => (
    <button onClick={onPress}>{typeof children === 'function' ? children({ pressed: false }) : children}</button>
  ),
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  Modal: ({ visible, children }: { visible: boolean; children: ReactNode }) => (visible ? <div>{children}</div> : null),
  TextInput: ({ accessibilityLabel, value, onChangeText }: { accessibilityLabel: string; value: string; onChangeText: (next: string) => void }) => (
    <input aria-label={accessibilityLabel} value={value} onChange={(event) => onChangeText(event.target.value)} />
  ),
  FlatList: ({ data, renderItem, ListHeaderComponent }: { data: unknown[]; renderItem: (row: { item: unknown; index: number }) => ReactNode; ListHeaderComponent: ReactNode }) => (
    <div>
      {ListHeaderComponent}
      {data.map((item, index) => (
        <section key={index}>{renderItem({ item, index })}</section>
      ))}
    </div>
  ),
});
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: ReactNode }) => children,
  usePanGesture: () => ({}),
}));
jest.mock('@/components/tray-bar', () => ({ TRAY_BAR_HEIGHT: 0, TrayBar: () => null, useTrayBarBottom: () => 0 }));
jest.mock('@/components/earlier-card', () => ({ EarlierCard: () => null }));
jest.mock('@/components/workout/workout-bar', () => ({ WorkoutBar: () => null }));
jest.mock('@/components/workout/workout-row', () => ({ WorkoutRow: () => null }));
jest.mock('@/components/day/check-in-card', () => ({ CheckInCard: () => null }));
jest.mock('@/components/day/plan-cards', () => ({ PlanCards: () => null }));
jest.mock('@/components/day/totals-card', () => ({ TotalsCard: () => null }));
jest.mock('@/components/day/add-to-day', () => ({ AddToDay: () => null }));
jest.mock('@/components/review/review-ready', () => ({ ReviewReady: () => null }));
jest.mock('@/hooks/use-distance-unit', () => ({ useDistanceUnit: () => 'mi' }));
jest.mock('@/hooks/use-bar-space', () => ({ useBarGrowth: () => 0, useWorkoutBarSpace: () => 0 }));
jest.mock('@/hooks/use-getting-started', () => ({ useGettingStarted: () => ({ steps: [], putAway: () => undefined }) }));
jest.mock('@/ctx/workout', () => ({ useWorkout: () => ({ workout: { exercises: [], startedAt: null }, dispatch: () => undefined }), newWorkoutKey: () => 'w' }));

const mockDispatch = jest.fn<(action: TrayAction) => void>();
let mockKeys = 0;
jest.mock('@/ctx/tray', () => ({
  useTray: () => ({ tray: { items: [], eatenAt: null, mealType: null, editingMealId: null }, dispatch: mockDispatch }),
  newTrayKey: () => `key-${mockKeys++}`,
}));

/** The database: what it has, and whether the favorites tables are in it yet. */
const mockDb = { applied: true, foods: [] as Row[], meals: [] as Row[], asked: [] as string[], saveFails: false, offline: false };
type Row = Record<string, unknown>;

const mockOats: Row = {
  id: 'oats', name: 'Oats', detail: null, brand: null, source: 'usda_sr_legacy', basis_unit: 'g',
  kcal_per_100: 380, protein_g_per_100: 13, carbs_g_per_100: 67, fat_g_per_100: 7,
  serving_label: null, serving_amount: null, label_photo_path: null, cooked_kind: 'none', is_mine: false,
  times_logged: 3, last_logged_at: '2026-12-29T12:00:00+00:00', last_amount: 45, last_portion_label: '45 g', last_entered_as: 'as_sold',
};
const item = (position: number, name: string, amount: number): Row => ({
  id: `i${position}`, food_id: null, position, name, detail: null, brand: null, amount, basis_unit: 'g', portion_label: null,
  kcal: amount, protein_g: 1, carbs_g: 1, fat_g: 1, numbers_from: 'estimate', entered_as: 'as_sold', cooked_kind: null, is_generic: false,
});
const mockLunch: Row = { id: 'm1', eaten_at: '2026-12-30T12:00:00-05:00', meal_type: 'lunch', meal_items: [item(0, 'Rice', 80), item(1, 'Curry', 300)] };

jest.mock('@/lib/supabase', () => {
  const missing = { data: null, error: { message: 'Could not find the table in the schema cache', code: 'PGRST205' } };
  const lost = { data: null, error: { message: 'Network request failed', code: '' } };
  const answer = (rows: unknown) => ({ data: rows, error: null });
  /** A query that takes any filter, and gives its answer when it is awaited. */
  const query = (table: string) => {
    let write: (() => unknown) | null = null;
    const read = () => (table === 'favorites' ? (mockDb.applied ? answer([...mockDb.meals]) : missing) : answer(table === 'meal_logs' ? [mockLunch] : []));
    const chain: Record<string, unknown> = {
      upsert: ({ food_id }: { food_id: string }) => {
        write = () => mockDb.foods.push({ ...mockOats, id: food_id, favorited_at: '2026-12-30T13:00:00+00:00' });
        return chain;
      },
      update: (changes: Row) => {
        write = () => (mockDb.meals = mockDb.meals.map((meal) => ({ ...meal, ...changes })));
        return chain;
      },
      delete: () => chain,
      eq: (column: string, value: string) => {
        if (table === 'favorites' && column === 'food_id') write = () => (mockDb.foods = mockDb.foods.filter(({ id }) => id !== value));
        return chain;
      },
      in: (_: string, ids: string[]) => {
        write = () => (mockDb.meals = mockDb.meals.filter(({ id }) => !ids.includes(String(id))));
        return chain;
      },
      then: (resolve: (value: unknown) => void) => {
        mockDb.asked.push(table);
        if (mockDb.offline) return resolve(lost);
        if (!write) return resolve(read());
        if (mockDb.saveFails) return resolve({ data: null, error: { message: 'You can have up to 200 favorites. Remove one to add another.', code: '22023' } });
        write();
        resolve(answer(null));
      },
    };
    for (const step of ['select', 'not', 'is', 'order', 'limit', 'gte', 'lt']) chain[step] = () => chain;
    return chain;
  };
  return {
    supabase: {
      from: query,
      rpc: async (name: string, args: { p_meal_type: string; p_items: Row[] }) => {
        mockDb.asked.push(name);
        if (mockDb.offline) return lost;
        if (name === 'recent_foods') return answer([mockOats]);
        if (!mockDb.applied) return { ...missing, error: { ...missing.error, code: 'PGRST202' } };
        if (name === 'favorite_foods') return answer([...mockDb.foods]);
        if (name !== 'save_favorite_meal') throw new Error(`Unexpected ${name}`);
        mockDb.meals.push({ id: 'fav', name: null, meal_type: args.p_meal_type, favorited_at: '2026-12-30T14:00:00+00:00', meal_items: args.p_items });
        return answer('fav');
      },
    },
  };
});
jest.mock('@/lib/plan', () => ({ planQuery: { queryKey: ['plan'], queryFn: async () => ({ versions: [], changes: [] }) } }));
jest.mock('@/lib/targets', () => ({ targetsQuery: { queryKey: ['targets'], queryFn: async () => [] } }));
jest.mock('@/lib/workouts', () => ({ workoutsBetween: async () => [], deleteWorkout: async () => undefined }));

const { default: FoodScreen } = jest.requireActual<typeof import('@/app/(tabs)/food')>('@/app/(tabs)/food');
const { DayView } = jest.requireActual<typeof import('@/components/day/day-view')>('@/components/day/day-view');

let screen: Screen;
const open = async (element: ReactElement) => {
  screen = await render(element, { client: new QueryClient() });
};
/** A chip or a row, by its words. */
const saying = (words: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll('button')].find((one) => one.textContent?.includes(words));
  if (!found) throw new Error(`Nothing to tap that says "${words}": ${text()}`);
  return found;
};
const labels = () => [...document.querySelectorAll('button')].map((one) => one.getAttribute('aria-label') ?? one.textContent ?? '');
const pressed = (label: string) => button(label).getAttribute('aria-pressed');
/** Chooses from the menu that was opened last. */
const choose = (choice: string) => screen.press({ click: () => mockAlert.mock.lastCall![2]!.find((one) => one.text === choice)!.onPress!() } as HTMLButtonElement);
const menu = () => mockAlert.mock.lastCall![2]!.map((one) => one.text);

beforeEach(() => {
  Object.assign(mockDb, { applied: true, foods: [], meals: [], asked: [], saveFails: false, offline: false });
  mockAlert.mockReset();
  mockDispatch.mockReset();
  jest.useFakeTimers({ now: new Date(2026, 11, 30, 15), doNotFake: ['queueMicrotask', 'nextTick'] });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('the Food tab', () => {
  it('marks a meal from its row, and logs the copy again from Favorites', async () => {
    await open(<FoodScreen />);
    expect(pressed('Favorite this lunch')).toBe('false');
    await screen.press(button('Favorite this lunch'));
    expect(pressed('Favorite this lunch')).toBe('true');

    await screen.press(saying('Favorites'));
    expect(text()).toContain('Rice, Curry');
    expect(text()).not.toContain('Today');
    await screen.press(saying('Rice, Curry'));
    const [action] = mockDispatch.mock.lastCall!;
    expect(action).toMatchObject({ type: 'add', items: [{ name: 'Rice', amount: 80 }, { name: 'Curry', amount: 300 }] });
  });

  it('unmarks a meal from its row', async () => {
    mockDb.meals = [{ ...mockLunch, id: 'fav', name: null, favorited_at: '2026-12-30T14:00:00+00:00' }];
    await open(<FoodScreen />);
    expect(pressed('Favorite this lunch')).toBe('true');
    await screen.press(button('Favorite this lunch'));
    expect(pressed('Favorite this lunch')).toBe('false');
    expect(mockDb.meals).toEqual([]);
  });

  it('marks a food from its portion sheet, and opens it from Favorites at the last amount', async () => {
    await open(<FoodScreen />);
    await screen.press(saying('Oats'));
    expect(pressed('Favorite Oats')).toBe('false');
    await screen.press(button('Favorite Oats'));
    expect(pressed('Favorite Oats')).toBe('true');
    await screen.press(saying('Cancel'));

    await screen.press(saying('Favorites'));
    expect(text()).not.toContain('Curry');
    await screen.press(saying('Oats'));
    expect(text()).toContain('Last time: 45 g');
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Amount in g"]')?.value).toBe('45');
    await screen.press(button('Favorite Oats'));
    expect(mockDb.foods).toEqual([]);
  });

  it('says how to add the first one', async () => {
    await open(<FoodScreen />);
    await screen.press(saying('Favorites'));
    expect(text()).toContain('No favorites yet.');
  });

  it('names a favorite meal, and removes it from its menu', async () => {
    mockDb.meals = [{ ...mockLunch, id: 'fav', name: 'Usual', favorited_at: '2026-12-30T14:00:00+00:00' }];
    await open(<FoodScreen />);
    await screen.press(saying('Favorites'));
    expect(text()).toContain('Usual');
    await screen.press(button('More for Usual'));
    await choose('Rename');
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Name of this meal"]')?.value).toBe('Usual');
    await screen.press(button('Save'));
    expect(text()).not.toContain('Name this meal');
    await screen.press(button('More for Usual'));
    await choose('Remove from favorites');
    expect(text()).toContain('No favorites yet.');
  });

  it('says so when a favorite cannot be saved, and puts the heart back', async () => {
    await open(<FoodScreen />);
    await screen.press(saying('Oats'));
    mockDb.saveFails = true;
    await screen.press(button('Favorite Oats'));
    expect(mockAlert.mock.lastCall!.slice(0, 2)).toEqual([
      'Your favorites did not change',
      'You can have up to 200 favorites. Remove one to add another.',
    ]);
    expect(pressed('Favorite Oats')).toBe('false');
  });

  it('puts the heart back at once without a connection, and can be tapped again', async () => {
    await open(<FoodScreen />);
    mockDb.offline = true;
    await screen.press(button('Favorite this lunch'));
    expect(mockAlert.mock.lastCall![0]).toBe('Your favorites did not change');
    expect(pressed('Favorite this lunch')).toBe('false');
    mockDb.offline = false;
    await screen.press(button('Favorite this lunch'));
    expect(pressed('Favorite this lunch')).toBe('true');
    expect(mockDb.meals).toHaveLength(1);
  });

  it('asks again on the next visit for what could not be loaded, and not for what was', async () => {
    mockDb.offline = true;
    await open(<FoodScreen />);
    await screen.wait(30_000); // until it stops trying by itself
    expect(text()).toContain('Network request failed');
    expect(labels()).not.toContain('Favorites');
    await screen.focus(false);
    mockDb.offline = false;
    await screen.focus(true);
    expect(text()).toContain('Oats');
    expect(text()).toContain('Rice, Curry');
    expect(labels()).toContain('Favorites');

    mockDb.asked = [];
    await screen.focus(false);
    await screen.focus(true);
    expect(mockDb.asked).toEqual([]);
  });

  it('works without favorites in the database: no tab, no hearts, no error, and no asking again', async () => {
    mockDb.applied = false;
    await open(<FoodScreen />);
    expect(text()).toContain('Oats');
    expect(text()).toContain('Rice, Curry');
    expect(text()).not.toContain('schema cache');
    expect(labels().filter((label) => /favorite/i.test(label))).toEqual([]);
    await screen.press(saying('Oats'));
    expect(text()).toContain('Last time: 45 g');
    expect(labels().filter((label) => /favorite/i.test(label))).toEqual([]);
    await screen.wait(30_000);
    expect(mockDb.asked.filter((asked) => asked === 'favorite_foods').length).toBeLessThanOrEqual(2);
  });
});

describe('a day', () => {
  const day = <DayView date={new Date(2026, 11, 30)} onChangeDate={() => undefined} showTodayExtras={false} />;

  it('marks a meal from its menu, and says that it is one', async () => {
    await open(day);
    await screen.press(button('More for lunch'));
    expect(menu()).toEqual(['Edit', 'Add to favorites', 'Delete', 'Cancel']);
    expect(text()).not.toContain('Favorite');
    await choose('Add to favorites');
    expect(text()).toContain('380 kcal · Favorite');
    await screen.press(button('More for lunch'));
    expect(menu()).toContain('Remove from favorites');
  });

  it('works without favorites in the database', async () => {
    mockDb.applied = false;
    await open(day);
    expect(text()).toContain('Curry');
    expect(text()).not.toContain('schema cache');
    await screen.press(button('More for lunch'));
    expect(menu()).toEqual(['Edit', 'Delete', 'Cancel']);
  });
});
