import { createHash } from 'node:crypto';
import type { MapDocument } from '@nri/contracts/map-studio';

const checked = new Set<string>();
const pixelChunks = new Set(['VP8 ', 'VP8L', 'ALPH', 'VP8X']);
const invalid = () => Object.assign(new Error('Invalid map image'), { statusCode: 400, code: 'INVALID' });

export async function verifyImage(uri: string) {
  const bytes = Buffer.from(uri.slice('data:image/webp;base64,'.length), 'base64');
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (checked.has(hash)) return;
  if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'RIFF' ||
      bytes.toString('ascii', 8, 12) !== 'WEBP' || bytes.readUInt32LE(4) !== bytes.length - 8) throw invalid();
  let offset = 12;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length || !pixelChunks.has(bytes.toString('ascii', offset, offset + 4))) throw invalid();
    const length = bytes.readUInt32LE(offset + 4);
    offset += 8 + length + length % 2;
  }
  if (offset !== bytes.length) throw invalid();
  const sharp = (await import('sharp')).default;
  try {
    const decoder = sharp(bytes, { limitInputPixels: 512 ** 2, failOn: 'warning' });
    const metadata = await decoder.metadata();
    if (metadata.format !== 'webp' || metadata.width > 512 || metadata.height > 512 || (metadata.pages ?? 1) !== 1) throw invalid();
    await decoder.raw().toBuffer();
  } catch { throw invalid(); }
  if (checked.size >= 256) checked.delete(checked.values().next().value!);
  checked.add(hash);
}

export async function verifyMapResources(document: MapDocument) {
  for (const resource of document.resources ?? []) {
    await verifyImage(resource.top);
    if (resource.dimetric) await verifyImage(resource.dimetric);
  }
}
