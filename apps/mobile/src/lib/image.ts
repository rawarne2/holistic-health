import type { CaptureImage } from '@hh/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { fitWithin, type Size } from '@/lib/image-size';

// Claude reads photos well at this size, and it keeps uploads to a few hundred KB.
const MAX_EDGE = 1568;

/** Shrinks a photo and returns it as base64 JPEG, ready to send to the capture API. */
export async function prepareImage(asset: { uri: string } & Size): Promise<CaptureImage> {
  const context = ImageManipulator.manipulate(asset.uri);
  const target = fitWithin(asset, MAX_EDGE);
  if (target) {
    context.resize(target);
  }
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  if (!saved.base64) {
    throw new Error('Could not read the photo.');
  }
  return { media_type: 'image/jpeg', data: saved.base64 };
}
