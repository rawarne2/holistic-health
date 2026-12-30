/** What deleting an account needs from the server. Each throws when it fails. */
export type AccountServer = {
  /** Deletes the account and every row of it, unless photos are still stored: then it deletes nothing. */
  deleteAccount: () => Promise<'deleted' | 'photos_left'>;
  /** The paths of some of the photos still stored. Empty when there are none. */
  somePhotos: () => Promise<string[]>;
  deletePhotos: (paths: string[]) => Promise<void>;
};

/** The word to type before an account can be deleted. */
export const DELETE_WORD = 'DELETE';

/** Any letter case, because dictation and some keyboards choose their own. */
export const isDeleteWord = (typed: string) => typed.trim().toUpperCase() === DELETE_WORD;

/** The account is still there, or may be, but photos of it are gone. */
export class PhotosDeletedError extends Error {}

/** Another phone can add a photo in between, so the account is asked for more than once, but not forever. */
const TRIES = 3;

async function deleteAllPhotos(server: AccountServer): Promise<void> {
  const deleted = new Set<string>();
  for (let paths = await server.somePhotos(); paths.length > 0; paths = await server.somePhotos()) {
    // Storage answers a delete it did not do without an error.
    if (paths.some((path) => deleted.has(path))) throw new Error('A photo could not be deleted.');
    await server.deletePhotos(paths);
    for (const path of paths) deleted.add(path);
  }
}

/**
 * Deletes the photos and then the account. It asks for the account first: the server refuses while photos are stored,
 * and any other failure shows up before a photo is gone. Throws unless the account was deleted: PhotosDeletedError when
 * photos may be gone by then.
 */
export async function deleteEverything(server: AccountServer): Promise<void> {
  let deleting = false;
  const deletePhotos = (paths: string[]) => {
    deleting = true;
    return server.deletePhotos(paths);
  };
  try {
    for (let left = TRIES; left > 0; left -= 1) {
      if ((await server.deleteAccount()) === 'deleted') return;
      if (left > 1) await deleteAllPhotos({ ...server, deletePhotos });
    }
    throw new Error('Some photos could not be deleted.');
  } catch (reason) {
    if (!deleting) throw reason;
    throw new PhotosDeletedError(reason instanceof Error ? reason.message : 'Unknown error');
  }
}
