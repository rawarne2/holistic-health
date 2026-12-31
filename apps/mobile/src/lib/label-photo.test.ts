import { beforeEach, expect, it, jest } from '@jest/globals';

import { saveLabelPhoto } from './foods';

/** The food in the database, or null once it was deleted, and the bucket of label photos. */
const mockDb = { food: null as { id: string; label_photo_path: string | null } | null, photos: [] as string[], fails: false };
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) },
    from: () => {
      let change = {};
      const chain = {
        update: (values: object) => ((change = values), chain),
        eq: () => chain,
        select: () => chain,
        then: (resolve: (value: unknown) => void) => {
          if (mockDb.fails) return resolve({ data: null, error: { message: 'no' } });
          if (mockDb.food) Object.assign(mockDb.food, change);
          resolve({ data: mockDb.food ? [{ id: mockDb.food.id }] : [], error: null });
        },
      };
      return chain;
    },
    storage: {
      from: () => ({
        upload: async (path: string) => (mockDb.photos.push(path), { error: null }),
        remove: async ([path]: string[]) => ((mockDb.photos = mockDb.photos.filter((one) => one !== path)), { error: null }),
      }),
    },
  },
}));

beforeEach(() => {
  Object.assign(mockDb, { food: { id: 'bar', label_photo_path: null }, photos: [], fails: false });
});

it('stores the photo and notes it on the food', async () => {
  await expect(saveLabelPhoto('bar', 'AAAA')).resolves.toBe('me/bar.jpg');
  expect(mockDb).toMatchObject({ food: { label_photo_path: 'me/bar.jpg' }, photos: ['me/bar.jpg'] });
});

it('keeps no photo that the food does not know of: deleting the food would leave it behind', async () => {
  mockDb.fails = true;
  await expect(saveLabelPhoto('bar', 'AAAA')).rejects.toThrow();
  expect(mockDb.photos).toEqual([]);
});

it('keeps no photo of a food that was deleted while it was uploading', async () => {
  mockDb.food = null;
  await expect(saveLabelPhoto('bar', 'AAAA')).rejects.toThrow();
  expect(mockDb.photos).toEqual([]);
});
