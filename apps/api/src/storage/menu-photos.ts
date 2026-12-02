import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { ApiError } from '../common/api-error.js';
import type { FileStorage } from './storage.js';

export const MENU_PHOTO_MAX_BYTES = 8 * 1024 * 1024;
const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'heif']);
const DAY = 86_400;

/**
 * Menu photos stay private like every file (SEC-17), but their links expire at a fixed time of
 * day, so a link is the same all day and phones can cache the picture.
 */
export async function menuPhotoUrl(storage: FileStorage, key: string, now = Date.now()) {
  const seconds = Math.floor(now / 1000);
  // Expires one to two days ahead, on a day boundary: the same link all day.
  const expires = (Math.floor(seconds / DAY) + 2) * DAY;
  return storage.stableUrl(key, new Date(expires * 1000));
}

/** Photo URLs for many items at once (null where there is no photo). */
export async function menuPhotoUrls(
  storage: FileStorage,
  items: { id: string; photoKey: string | null }[],
): Promise<Map<string, string>> {
  const pairs = await Promise.all(
    items
      .filter((i) => i.photoKey)
      .map(async (i) => [i.id, await menuPhotoUrl(storage, i.photoKey!)] as const),
  );
  return new Map(pairs);
}

/** Re-encodes an upload (drops location and anything hidden, SEC-25) and stores it. */
export async function storeMenuPhoto(
  storage: FileStorage,
  tenantId: string,
  itemId: string,
  buffer: Buffer,
): Promise<string> {
  const meta = await sharp(buffer)
    .metadata()
    .catch(() => null);
  if (!meta?.format || !ACCEPTED.has(meta.format))
    throw new ApiError('photo_invalid', { reason: 'format' });
  const clean = await sharp(buffer)
    .rotate()
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
  const key = `menu/${tenantId}/${itemId}/${randomBytes(8).toString('hex')}.jpg`;
  await storage.put(key, clean, 'image/jpeg');
  return key;
}
