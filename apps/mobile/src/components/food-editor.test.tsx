import type { Food, TrayItem } from '@hh/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';
import { type ReactElement, type ReactNode } from 'react';

import { button, field, render, text, type Screen } from '@/test/render';

type AlertButton = { text: string; onPress?: () => void };
const mockAlert = jest.fn<(title: string, message?: string, buttons?: AlertButton[]) => void>();
Object.assign(jest.requireMock<object>('react-native'), {
  Alert: { alert: mockAlert },
  Pressable: ({ children, onPress }: { children: ReactNode | ((state: { pressed: boolean }) => ReactNode); onPress: () => void }) => (
    <button onClick={onPress}>{typeof children === 'function' ? children({ pressed: false }) : children}</button>
  ),
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  Modal: ({ visible, children }: { visible: boolean; children: ReactNode }) => (visible ? <div>{children}</div> : null),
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
jest.mock('@/ctx/tray', () => ({ newTrayKey: () => 'key' }));
jest.mock('@/components/favorites/favorite-button', () => ({ FavoriteFoodButton: () => null }));
jest.mock('@/lib/match', () => ({ modifyItem: async () => undefined }));
jest.mock('@/lib/api', () => ({ ApiRequestError: class extends Error {} }));

type Row = Record<string, unknown> & { id: string; name: string };
/** The database, and the bucket of label photos. */
const mockDb = { foods: [] as Row[], photos: [] as string[], canSave: true, storageFails: false, slowPhoto: false, slowSave: false };
let mockLetPhotoGo: () => void = () => undefined;
let mockLetSaveGo: () => void = () => undefined;

const BAR: Row = {
  id: 'bar', owner_id: 'me', name: 'Oat bar', detail: null, brand: null, source: 'label', basis_unit: 'g',
  kcal_per_100: 500, protein_g_per_100: 10, carbs_g_per_100: 60, fat_g_per_100: 20,
  fiber_g_per_100: null, sugar_g_per_100: null, sat_fat_g_per_100: null, sodium_mg_per_100: null,
  serving_label: '1 bar', serving_amount: 40, label_photo_path: 'me/bar.jpg', cooked_kind: 'none',
};
const food = (row: Row): Food => ({ ...(row as unknown as Food), is_mine: row.owner_id === 'me', times_logged: 0, last_logged_at: null });

jest.mock('@/lib/supabase', () => {
  const answer = (data: unknown) => ({ data, error: null });
  const query = (table: string) => {
    let id: string | null = null;
    let deleting = false;
    let single = false;
    const chain: Record<string, unknown> = {
      select: () => chain,
      order: () => chain,
      range: () => chain,
      delete: () => ((deleting = true), chain),
      eq: (column: string, value: string) => (column === 'owner_id' ? chain : ((id = value), chain)),
      maybeSingle: () => ((single = true), chain),
      then: (resolve: (value: unknown) => void) => {
        const found = mockDb.foods.filter((one) => id === null || one.id === id);
        if (table === 'food_portions') return resolve(answer(found.map((one) => ({ label: one.serving_label, amount: one.serving_amount }))));
        if (table === 'food_nutrients') return resolve(answer(null));
        if (deleting) mockDb.foods = mockDb.foods.filter((one) => one.id !== id);
        resolve(answer(single ? (found[0] ?? null) : found));
      },
    };
    return chain;
  };
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) },
      from: query,
      rpc: async (_: string, args: { p_food_id: string; p_food: object }) => {
        if (mockDb.slowSave) await new Promise<void>((resolve) => (mockLetSaveGo = resolve));
        if (!mockDb.canSave) return { data: null, error: { message: 'Could not find the function', code: 'PGRST202' } };
        mockDb.foods = mockDb.foods.map((one) => (one.id === args.p_food_id ? { ...one, ...args.p_food } : one));
        return answer(args.p_food_id);
      },
      storage: {
        from: () => ({
          createSignedUrls: async () => answer([]),
          remove: async ([path]: string[]) => {
            if (mockDb.slowPhoto) await new Promise<void>((resolve) => (mockLetPhotoGo = resolve));
            if (mockDb.storageFails) return { data: null, error: { message: 'no' } };
            mockDb.photos = mockDb.photos.filter((one) => one !== path);
            return answer([]);
          },
        }),
      },
    },
  };
});

const { default: MyFoodsScreen } = jest.requireActual<typeof import('@/app/my-foods')>('@/app/my-foods');
const { PortionSheet } = jest.requireActual<typeof import('./portion-sheet')>('./portion-sheet');

let screen: Screen;
const open = async (element: ReactElement) => {
  screen = await render(element, { client: new QueryClient() });
};
const saying = (words: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll('button')].find((one) => one.textContent?.includes(words));
  if (!found) throw new Error(`Nothing to tap that says "${words}": ${text()}`);
  return found;
};
const labels = () => [...document.querySelectorAll('button')].map((one) => one.getAttribute('aria-label') ?? '');
const choose = (choice: string) => screen.press({ click: () => mockAlert.mock.lastCall![2]!.find((one) => one.text === choice)!.onPress!() } as HTMLButtonElement);
const names = () => [...document.querySelectorAll('section')].map((row) => row.querySelector('p')?.textContent);

beforeEach(() => {
  Object.assign(mockDb, {
    foods: [BAR, { ...BAR, id: 'apple', name: 'apple pie', label_photo_path: null }],
    photos: ['me/bar.jpg'],
    canSave: true,
    storageFails: false,
    slowPhoto: false,
    slowSave: false,
  });
  mockAlert.mockReset();
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('Your foods', () => {
  it('lists them by name, and shows what was changed', async () => {
    await open(<MyFoodsScreen />);
    expect(names()).toEqual(['apple pie', 'Oat bar']);
    expect(field('Search your foods')).toBeNull();
    await screen.press(saying('Oat bar'));
    expect(field('Calories')!.value).toBe('200');
    await screen.type('Name', 'Honey bar');
    await screen.press(button('Save changes'));
    expect(text()).not.toContain('Edit food');
    expect(names()).toEqual(['apple pie', 'Honey bar']);
    expect(mockDb.foods[0]).toMatchObject({ name: 'Honey bar', kcal_per_100: 500, label_photo_path: 'me/bar.jpg' });
  });

  it('can be searched when there are many, by brand too', async () => {
    mockDb.foods = Array.from({ length: 10 }, (_, i) => ({ ...BAR, id: `${i}`, name: `Bar ${i}`, brand: i === 7 ? 'Mill' : null }));
    await open(<MyFoodsScreen />);
    await screen.type('Search your foods', 'mill bar');
    expect(names()).toEqual(['Bar 7']);
    await screen.type('Search your foods', 'soup');
    expect(text()).toContain('No match for "soup".');
  });

  it('keeps what you typed when it cannot be saved', async () => {
    mockDb.canSave = false;
    await open(<MyFoodsScreen />);
    await screen.press(saying('Oat bar'));
    await screen.type('Calories', '210');
    await screen.press(button('Save changes'));
    expect(text()).toContain('Foods cannot be changed yet. Nothing was saved.');
    expect(field('Calories')!.value).toBe('210');
  });

  it('asks once, then deletes the food and its photo', async () => {
    await open(<MyFoodsScreen />);
    await screen.press(saying('Oat bar'));
    await screen.press(button('Delete food'));
    expect(mockDb.foods).toHaveLength(2);
    const [title, message] = mockAlert.mock.lastCall!;
    expect(title).toBe('Delete Oat bar?');
    expect(message).toContain('Its label photo is deleted too.');
    await choose('Delete');
    expect(names()).toEqual(['apple pie']);
    expect(text()).not.toContain('Edit food');
    expect(mockDb.photos).toEqual([]);
    expect(mockAlert).toHaveBeenCalledTimes(1);
  });

  it('says so when the photo is still stored, and tries again', async () => {
    mockDb.storageFails = true;
    await open(<MyFoodsScreen />);
    await screen.press(saying('Oat bar'));
    await screen.press(button('Delete food'));
    await choose('Delete');
    expect(names()).toEqual(['apple pie']);
    expect(text()).toContain('Its label photo could not be deleted. It is still stored in your account');
    await screen.press(button('Try again'));
    expect(text()).toContain('That did not work either.');
    mockDb.storageFails = false;
    await screen.press(button('Try again'));
    expect(text()).not.toContain('Food deleted');
    expect(mockDb.photos).toEqual([]);
  });

  it('still says so when the sheet was closed while it was deleting', async () => {
    Object.assign(mockDb, { storageFails: true, slowPhoto: true });
    await open(<MyFoodsScreen />);
    await screen.press(saying('Oat bar'));
    await screen.press(button('Delete food'));
    await choose('Delete');
    await screen.press(saying('Cancel'));
    await screen.press({ click: () => mockLetPhotoGo() } as HTMLButtonElement);
    expect(mockAlert.mock.lastCall![0]).toBe('Food deleted');
    expect(mockAlert.mock.lastCall![1]).toContain('still stored');
  });
});

describe('the portion sheet', () => {
  const onDone = jest.fn<(item: TrayItem) => void>();
  const onClose = jest.fn();
  const sheet = (row: Row) => <PortionSheet food={food(row)} initial={{ amount: 80, portionLabel: '2 bars' }} onClose={onClose} onDone={onDone} />;
  beforeEach(() => {
    onDone.mockReset();
    onClose.mockReset();
  });

  it('counts your portion at the corrected serving', async () => {
    await open(sheet(BAR));
    expect(field('Amount in g')!.value).toBe('80');
    await screen.press(button('Change or delete Oat bar'));
    await screen.type('which weighs (g)', '45');
    await screen.press(button('Save changes'));
    expect([field('How many portions')!.value, field('Amount in g')!.value]).toEqual(['2', '90']);
    await screen.press(button('Add'));
    expect(onDone.mock.lastCall![0]).toMatchObject({ foodId: 'bar', amount: 90, portionLabel: '2 bars', per100: { kcal_per_100: 444.44 } });
  });

  it('goes back to the portion when nothing is saved, and closes when the food is deleted', async () => {
    await open(sheet(BAR));
    await screen.press(button('Change or delete Oat bar'));
    await screen.press(saying('Cancel'));
    expect(field('Amount in g')!.value).toBe('80');
    expect(onClose).not.toHaveBeenCalled();
    await screen.press(button('Change or delete Oat bar'));
    await screen.press(button('Delete food'));
    await choose('Delete');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('never goes on with the numbers from before a change that is being saved', async () => {
    mockDb.slowSave = true;
    await open(sheet(BAR));
    await screen.press(button('Change or delete Oat bar'));
    await screen.type('Calories', '100');
    await screen.press(button('Save changes'));
    await screen.press(saying('Cancel'));
    expect(labels()).toContain('Saving…');
    await screen.press({ click: () => mockLetSaveGo() } as HTMLButtonElement);
    await screen.press(button('Add'));
    expect(onDone.mock.lastCall![0]).toMatchObject({ per100: { kcal_per_100: 250 } });
  });

  it('offers neither for a shared food', async () => {
    await open(sheet({ ...BAR, owner_id: null, source: 'open_food_facts' }));
    expect(labels()).toContain('Add');
    expect(labels().filter((label) => /Change or delete/.test(label))).toEqual([]);
  });
});
