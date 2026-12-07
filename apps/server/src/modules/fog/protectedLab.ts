import { createHash, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { fogLabByteLimit, fogLabHeaderLimit, fogLabManifest, type FogLabManifest, type FogLabStrategy } from '@nri/contracts';
import type { Raster } from './raster.js';

type Rectangle = { x: number; y: number; width: number; height: number };
type Frame = Raster & { revision: string };
const channels = 3;
const retentionMs = 25_000;
const maximumEntries = 8;
const maximumBytes = 32 * 1024 * 1024;
const tileSizes = { 'tiles-128': 128, 'tiles-256': 256, 'tiles-512': 512 } as const;

function grid(width: number, height: number, size: number): Rectangle[] {
  const result: Rectangle[] = [];
  for (let y = 0; y < height; y += size) {
    for (let x = 0; x < width; x += size) {
      result.push({ x, y, width: Math.min(size, width - x), height: Math.min(size, height - y) });
    }
  }
  return result;
}

function differs(frame: Raster, base: Raster, rectangle: Rectangle) {
  for (let y = rectangle.y; y < rectangle.y + rectangle.height; y++) {
    const start = (y * frame.width + rectangle.x) * channels;
    const end = start + rectangle.width * channels;
    if (frame.pixels.compare(base.pixels, start, end, start, end) !== 0) return true;
  }
  return false;
}

function boundingBox(rectangles: Rectangle[]): Rectangle | undefined {
  if (!rectangles.length) return undefined;
  const x = Math.min(...rectangles.map(rect => rect.x));
  const y = Math.min(...rectangles.map(rect => rect.y));
  return { x, y, width: Math.max(...rectangles.map(rect => rect.x + rect.width)) - x,
    height: Math.max(...rectangles.map(rect => rect.y + rect.height)) - y };
}

function regions(frame: Raster, baseline: Frame | undefined, strategy: FogLabStrategy) {
  const base = baseline && baseline.width === frame.width && baseline.height === frame.height ? baseline : undefined;
  const complete = { x: 0, y: 0, width: frame.width, height: frame.height };
  if (strategy in tileSizes) {
    const size = tileSizes[strategy as keyof typeof tileSizes];
    const tiles = grid(frame.width, frame.height, size);
    return { base: base?.revision ?? null, rectangles: base ? tiles.filter(tile => differs(frame, base, tile)) : tiles };
  }
  if (!base) return { base: null, rectangles: [complete] };
  const changed = boundingBox(grid(frame.width, frame.height, 32).filter(block => differs(frame, base, block)));
  if (strategy === 'hybrid' && changed && changed.width * changed.height > frame.width * frame.height * .35) {
    return { base: null, rectangles: [complete] };
  }
  return { base: base.revision, rectangles: changed ? [changed] : [] };
}

function extract(frame: Raster, rectangle: Rectangle) {
  if (rectangle.width === frame.width && rectangle.height === frame.height) return frame.pixels;
  const stride = rectangle.width * channels;
  const output = Buffer.allocUnsafe(rectangle.height * stride);
  for (let row = 0; row < rectangle.height; row++) {
    const source = ((rectangle.y + row) * frame.width + rectangle.x) * channels;
    frame.pixels.copy(output, row * stride, source, source + stride);
  }
  return output;
}

export async function encodeFogLab(frame: Raster, base: Frame | undefined, strategy: FogLabStrategy, mark?: (stage: string) => void) {
  if (frame.width <= 0 || frame.height <= 0 || frame.width > 1280 || frame.height > 1280 ||
      frame.pixels.length !== frame.width * frame.height * channels) throw new RangeError('Invalid authorized fog frame');
  const { base: ancestry, rectangles } = regions(frame, base, strategy);
  mark?.('labRegions');
  const revision = randomBytes(16).toString('hex');
  const payloads: Buffer[] = [];
  const parts: FogLabManifest['parts'] = [];
  // Keep the encoder sequential inside a request. Route admission bounds concurrent rasters across viewers.
  for (const rectangle of rectangles) {
    const { x, y, width, height } = rectangle;
    const bytes = await sharp(extract(frame, rectangle), { raw: { width, height, channels } })
      .webp({ lossless: true, effort: 1, quality: 20 }).toBuffer();
    parts.push({ ...rectangle, id: [x, y, width, height].join(':'), bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex') });
    payloads.push(bytes);
  }
  mark?.('labEncodeAndHash');
  const manifest = fogLabManifest.parse({ version: 1, revision, base: ancestry, width: frame.width, height: frame.height, parts });
  const header = Buffer.from(JSON.stringify(manifest), 'utf8');
  const length = 4 + header.length + payloads.reduce((sum, part) => sum + part.length, 0);
  if (header.length > fogLabHeaderLimit || length > fogLabByteLimit) throw new RangeError('Oversized fog lab packet');
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(header.length);
  const packet = Buffer.concat([prefix, header, ...payloads], length);
  mark?.('labPacket');
  return { packet, manifest, frame: { ...frame, revision } };
}

export function createFogLabCache(now = () => performance.now()) {
  const entries = new Map<string, { scope: string; frame: Frame; expires: number }>();
  let bytes = 0;
  function discard(revision: string) {
    const entry = entries.get(revision);
    if (!entry) return;
    bytes -= entry.frame.pixels.length;
    entries.delete(revision);
  }
  return {
    get(scope: string, revision: string | undefined) {
      if (!revision) return undefined;
      const entry = entries.get(revision);
      if (!entry || entry.scope !== scope) return undefined;
      if (entry.expires <= now()) { discard(revision); return undefined; }
      return entry.frame;
    },
    remember(scope: string, frame: Frame) {
      if (frame.pixels.length > maximumBytes) return;
      for (const [revision, entry] of entries) if (entry.expires <= now()) discard(revision);
      while (entries.size >= maximumEntries || bytes + frame.pixels.length > maximumBytes) {
        const oldest = entries.keys().next();
        if (oldest.done) break;
        discard(oldest.value);
      }
      entries.set(frame.revision, { scope, frame, expires: now() + retentionMs });
      bytes += frame.pixels.length;
    },
  };
}
