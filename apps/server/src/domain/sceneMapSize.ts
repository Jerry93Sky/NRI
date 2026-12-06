import { resolve } from 'node:path';
import sharp from 'sharp';
import { uploadDirectory } from '../config/runtime.js';

/** Use the uploaded image aspect while keeping ordinary maps near the default board size. */
export async function sceneMapSize(storageKey: string): Promise<{ width: number; height: number } | undefined> {
  try {
    const { width, height } = await sharp(resolve(uploadDirectory, storageKey)).metadata();
    if (!width || !height) return undefined;
    const scale = Math.max(2048 / Math.max(width, height), 256 / Math.min(width, height));
    const size = { width: Math.round(width * scale), height: Math.round(height * scale) };
    return Math.max(size.width, size.height) <= 16_384 ? size : undefined;
  } catch {
    // Keep scene creation compatible with older assets whose file was moved or is unreadable.
    return undefined;
  }
}
