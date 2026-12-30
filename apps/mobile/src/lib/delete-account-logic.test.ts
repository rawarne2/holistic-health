import { describe, expect, it } from '@jest/globals';

import { deleteEverything, isDeleteWord, PhotosDeletedError, type AccountServer } from './delete-account-logic';

/** A pretend server holding photos, that writes down what it was asked, and deletes only once they are gone. */
function fakeServer({ photos = [] as string[], page = 2, ...over }: { photos?: string[]; page?: number } & Partial<AccountServer> = {}) {
  let left = [...photos];
  let account = true;
  const log: string[] = [];
  const server: AccountServer = {
    deleteAccount: async () => {
      log.push('account');
      if (left.length > 0) return 'photos_left';
      account = false;
      return 'deleted';
    },
    somePhotos: async () => left.slice(0, page),
    deletePhotos: async (paths) => {
      log.push(`photos ${paths.join(' ')}`);
      left = left.filter((path) => !paths.includes(path));
    },
    ...over,
  };
  return { server, log, state: () => ({ account, left }) };
}

describe('isDeleteWord', () => {
  it.each(['DELETE', ' DELETE ', 'delete', 'Delete'])('accepts %j', (typed) => expect(isDeleteWord(typed)).toBe(true));
  it.each(['', 'DELET', 'DELETE it', 'KEEP'])('refuses %j', (typed) => expect(isDeleteWord(typed)).toBe(false));
});

describe('deleteEverything', () => {
  it('deletes the account when there are no photos', async () => {
    const { server, log, state } = fakeServer();
    await deleteEverything(server);
    expect(log).toEqual(['account']);
    expect(state().account).toBe(false);
  });

  it('deletes every page of photos before the account', async () => {
    const { server, log, state } = fakeServer({ photos: ['a', 'b', 'c'] });
    await deleteEverything(server);
    expect(log).toEqual(['account', 'photos a b', 'photos c', 'account']);
    expect(state()).toEqual({ account: false, left: [] });
  });

  it('deletes no photo when the account cannot be deleted at all', async () => {
    const { server, log, state } = fakeServer({
      photos: ['a'],
      deleteAccount: async () => {
        throw new Error('no such function');
      },
    });
    await expect(deleteEverything(server)).rejects.toThrow('no such function');
    expect(log).toEqual([]);
    expect(state().left).toEqual(['a']);
  });

  it('keeps the account when photos cannot be deleted', async () => {
    const { server, state } = fakeServer({
      photos: ['a'],
      deletePhotos: async () => {
        throw new Error('offline');
      },
    });
    await expect(deleteEverything(server)).rejects.toThrow('offline');
    expect(state().account).toBe(true);
  });

  it('says so when the photos went but the account did not', async () => {
    let asked = 0;
    const { server, state } = fakeServer({
      photos: ['a'],
      deleteAccount: async () => {
        asked += 1;
        if (asked === 1) return 'photos_left';
        throw new Error('offline');
      },
    });
    await expect(deleteEverything(server)).rejects.toBeInstanceOf(PhotosDeletedError);
    expect(state().left).toEqual([]);
  });

  it('does not say photos are gone when none were', async () => {
    const { server } = fakeServer({
      photos: ['a'],
      somePhotos: async () => {
        throw new Error('offline');
      },
    });
    await expect(deleteEverything(server)).rejects.not.toBeInstanceOf(PhotosDeletedError);
  });

  it('stops, instead of going round forever, when a photo does not go', async () => {
    const { server, state } = fakeServer({ photos: ['a'], deletePhotos: async () => {} });
    await expect(deleteEverything(server)).rejects.toThrow('photo');
    expect(state().account).toBe(true);
  });

  it('stops when the server sees photos that the app cannot', async () => {
    let asked = 0;
    const { server } = fakeServer({
      deleteAccount: async () => {
        asked += 1;
        return 'photos_left';
      },
    });
    await expect(deleteEverything(server)).rejects.toThrow('photo');
    expect(asked).toBe(3);
  });
});
