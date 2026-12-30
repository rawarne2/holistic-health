import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { deleteAccount } from './delete-account';

type Answer = { data?: unknown; error: { message: string; code?: string } | null };

const mockRpc = jest.fn<(name: string) => Promise<Answer>>();
const mockList = jest.fn<(folder: string, options: object) => Promise<Answer>>();
const mockRemove = jest.fn<(paths: string[]) => Promise<Answer>>();
const mockSignOut = jest.fn<(options: object) => Promise<Answer>>();
const mockFrom = jest.fn((_bucket: string) => ({ list: mockList, remove: mockRemove }));
const mockClearDisk = jest.fn(async () => true);

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-image', () => ({ Image: { clearDiskCache: () => mockClearDisk(), clearMemoryCache: async () => true } }));
jest.mock('@/lib/foods', () => ({ LABEL_BUCKET: 'labels', signedInUserId: async () => 'me' }));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (name: string) => mockRpc(name),
    storage: { from: (bucket: string) => mockFrom(bucket) },
    auth: { signOut: (options: object) => mockSignOut(options) },
  },
}));

const PHOTOS_LEFT = { error: { message: 'Delete the stored photos first', code: '55000' } };

beforeEach(async () => {
  jest.clearAllMocks();
  mockSignOut.mockResolvedValue({ error: null });
  mockRemove.mockResolvedValue({ error: null });
  await AsyncStorage.multiSet([['tray:v1', '{}'], ['workout:v1', '{}'], ['added-later:v1', 'x']]);
});

describe('deleteAccount', () => {
  it('deletes your photos and account, then signs out and forgets everything on this phone', async () => {
    mockRpc.mockResolvedValueOnce(PHOTOS_LEFT).mockResolvedValueOnce({ error: null });
    mockList.mockResolvedValueOnce({ data: [{ name: 'a.jpg' }, { name: 'b.jpg' }], error: null }).mockResolvedValueOnce({ data: [], error: null });

    await deleteAccount();

    expect(mockFrom.mock.calls.every(([bucket]) => bucket === 'labels')).toBe(true);
    expect(mockList.mock.calls[0]![0]).toBe('me');
    expect(mockRemove).toHaveBeenCalledWith(['me/a.jpg', 'me/b.jpg']);
    expect(mockRpc.mock.calls).toEqual([['delete_my_account'], ['delete_my_account']]);
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
    expect(mockClearDisk).toHaveBeenCalled();
  });

  it('stays signed in and keeps what is on this phone when the account was not deleted', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'Failed to fetch' } });

    await expect(deleteAccount()).rejects.toThrow('Failed to fetch');

    expect(mockRemove).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(await AsyncStorage.getAllKeys()).toHaveLength(3);
  });

  it('touches no photo while the database has no such function', async () => {
    // What the API answers before the migration is applied.
    mockRpc.mockResolvedValue({ error: { message: 'Could not find the function public.delete_my_account', code: 'PGRST202' } });

    await expect(deleteAccount()).rejects.toThrow('Could not find the function');

    expect(mockList).not.toHaveBeenCalled();
    expect(mockRemove).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(await AsyncStorage.getAllKeys()).toHaveLength(3);
  });

  it('does not report a failure once the account is gone', async () => {
    mockRpc.mockResolvedValue({ error: null });
    mockSignOut.mockRejectedValue(new Error('keychain'));
    mockClearDisk.mockRejectedValueOnce(new Error('disk'));

    await expect(deleteAccount()).resolves.toBeUndefined();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });
});
