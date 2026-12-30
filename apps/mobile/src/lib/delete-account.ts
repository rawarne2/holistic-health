import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';

import { deleteEverything, type AccountServer } from '@/lib/delete-account-logic';
import { LABEL_BUCKET, signedInUserId } from '@/lib/foods';
import { supabase } from '@/lib/supabase';

/** `delete_my_account` refuses with this code while photos are stored. */
const PHOTOS_LEFT = '55000';
/** Storage deletes up to 1,000 files at once. */
const PHOTOS_AT_ONCE = 1000;

/** Everything goes through your own sign-in: the database function and the storage rules reach only your own data. */
function accountServer(userId: string): AccountServer {
  const photos = () => supabase.storage.from(LABEL_BUCKET);
  return {
    deleteAccount: async () => {
      const { error } = await supabase.rpc('delete_my_account');
      if (error?.code === PHOTOS_LEFT) return 'photos_left';
      if (error) throw new Error(error.message);
      return 'deleted';
    },
    somePhotos: async () => {
      const { data, error } = await photos().list(userId, { limit: PHOTOS_AT_ONCE });
      if (error) throw new Error(error.message);
      return data.map(({ name }) => `${userId}/${name}`);
    },
    deletePhotos: async (paths) => {
      const { error } = await photos().remove(paths);
      if (error) throw new Error(error.message);
    },
  };
}

/** Signs out here and removes what the app keeps on this phone. A step that fails never stops the others. */
async function forgetOnThisPhone(): Promise<void> {
  // Signing out also empties the tray, the live workout and the cached data (RootNavigator). "local" needs no answer
  // from the server, where this account is no longer known.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  await Promise.allSettled([
    // Every key, not a list of them, so one added later is not forgotten.
    AsyncStorage.getAllKeys().then((keys) => AsyncStorage.multiRemove([...keys])),
    Image.clearDiskCache(),
    Image.clearMemoryCache(),
  ]);
}

/**
 * Deletes the signed-in user's photos, account and all of its data for good, then signs out. Throws when the account
 * may still be there; you are then still signed in and can try again.
 */
export async function deleteAccount(): Promise<void> {
  await deleteEverything(accountServer(await signedInUserId()));
  await forgetOnThisPhone();
}
