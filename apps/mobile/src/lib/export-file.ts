import { Directory, File, Paths } from 'expo-file-system';
import { Platform, Share } from 'react-native';

import { exportText } from '@/lib/export-data';
import { exportFileName, type ExportKind } from '@/lib/export-logic';

/** A folder of its own in the app's cache, so removing exports can touch nothing else. */
const folder = () => new Directory(Paths.cache, 'Export');

/** Removes every exported file. What cannot be removed now is tried again when the app or the export screen next opens. */
export function removeExports(): void {
  try {
    const exports = folder();
    if (exports.exists) exports.delete();
  } catch {
    // Nothing for a person to do about it, and the phone clears its cache too.
  }
}

/** Makes the file and returns its address on this phone. Only the newest export is kept. */
export async function makeExport(kind: ExportKind): Promise<string> {
  const now = new Date();
  const text = await exportText(kind, now);
  removeExports();
  const exports = folder();
  exports.create({ intermediates: true, idempotent: true });
  const file = new File(exports, exportFileName(kind, now));
  await file.write(text);
  return file.uri;
}

/** Opens the share sheet for a file. The file stays until `removeExports`, so it can be shared again. */
export async function shareExport(uri: string): Promise<void> {
  // React Native's share sheet takes a file on iOS only.
  if (Platform.OS !== 'ios') throw new Error('Sharing the file works on iPhone only for now.');
  await Share.share({ url: uri });
}
