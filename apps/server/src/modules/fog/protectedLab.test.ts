import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { fogLabManifest, fogLabStrategy, type FogLabStrategy } from '@nri/contracts';
import { createFogLabCache, encodeFogLab } from './protectedLab.js';
import { fogLayout } from './mask.js';
import { composeFogPixels, type Raster } from './raster.js';

async function replay(packet: Buffer, base?: Raster) {
  const header = packet.readUInt32BE();
  const manifest = fogLabManifest.parse(JSON.parse(packet.subarray(4, 4 + header).toString()));
  const pixels = manifest.base && base ? Buffer.from(base.pixels) : Buffer.alloc(manifest.width * manifest.height * 3);
  let offset = header + 4;
  for (const part of manifest.parts) {
    const bytes = packet.subarray(offset, offset + part.bytes);
    offset += part.bytes;
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(part.sha256);
    const { data, info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([part.width, part.height, 3]);
    for (let row = 0; row < part.height; row++) {
      const start = (part.y + row) * manifest.width * 3 + part.x * 3;
      data.copy(pixels, start, row * part.width * 3, (row + 1) * part.width * 3);
    }
  }
  expect(offset).toBe(packet.length);
  return pixels;
}

function frameFixture() {
  const layout = fogLayout(411, 399);
  const bytes = layout.width * layout.height * 3;
  const firstPixels = Buffer.alloc(bytes, 217);
  const secondPixels = Buffer.from(firstPixels);
  for (let y = 0; y < layout.height; y++) {
    secondPixels.fill(99, (y * layout.width + 350) * 3, (y + 1) * layout.width * 3);
  }
  const visible = Buffer.alloc(layout.bytes);
  const explored = Buffer.alloc(layout.bytes);
  visible[0] = 3;
  // The known-but-not-visible tile is shaded. The differing ground is unknown.
  explored[1] = 1;
  const source = (pixels: Buffer) => ({ width: layout.width, height: layout.height, pixels });
  return { first: composeFogPixels(layout, visible, explored, source(firstPixels)),
    equivalent: composeFogPixels(layout, visible, explored, source(secondPixels)),
    blank: composeFogPixels(layout, Buffer.alloc(layout.bytes), Buffer.alloc(layout.bytes), source(secondPixels)) };
}

describe('isolated protected fog transport', () => {
  it.each([...fogLabStrategy.options])('preserves redaction and replay using %s', async (strategy: FogLabStrategy) => {
    const { first, equivalent, blank } = frameFixture();
    expect(first.pixels.equals(equivalent.pixels)).toBe(true);
    expect(first.pixels.equals(blank.pixels)).toBe(false);
    const initial = await encodeFogLab(first, undefined, strategy);
    expect((await replay(initial.packet)).equals(first.pixels)).toBe(true);
    expect(initial.manifest.base).toBeNull();
    const same = await encodeFogLab(equivalent, initial.frame, strategy);
    expect(same.manifest.parts).toEqual([]);
    expect((await replay(same.packet, first)).equals(equivalent.pixels)).toBe(true);
    const hidden = await encodeFogLab(blank, same.frame, strategy);
    expect((await replay(hidden.packet, equivalent)).equals(blank.pixels)).toBe(true);
  });

  it('uses a fresh complete image for a large hybrid change and resizes', async () => {
    const previous = await encodeFogLab({ width: 257, height: 259, pixels: Buffer.alloc(257 * 259 * 3) }, undefined, 'hybrid');
    const next = { ...previous.frame, pixels: Buffer.alloc(257 * 259 * 3, 252) };
    const replacement = await encodeFogLab(next, previous.frame, 'hybrid');
    expect(replacement.manifest.base).toBeNull();
    expect((await replay(replacement.packet)).equals(next.pixels)).toBe(true);
    const resized = await encodeFogLab({ width: 129, height: 131, pixels: Buffer.alloc(129 * 131 * 3) }, previous.frame, 'tiles-128');
    expect(resized.manifest.base).toBeNull();
    expect(resized.manifest.parts).toHaveLength(4);
  });

  it('isolates cached ancestry by scope, size and expiry', async () => {
    let time = 0;
    const cache = createFogLabCache(() => time);
    const frame = { width: 4, height: 4, pixels: Buffer.alloc(48) };
    const initial = await encodeFogLab(frame, undefined, 'tiles-128');
    expect(cache.get('A', initial.frame.revision)).toBeUndefined();
    cache.remember('A', initial.frame);
    expect(cache.get('B', initial.frame.revision)).toBeUndefined();
    expect(cache.get('A', initial.frame.revision)).toEqual(initial.frame);
    for (let i = 0; i < 8; i++) {
      const entry = await encodeFogLab(frame, undefined, 'rectangle');
      cache.remember('A', entry.frame);
      if (i === 7) {
        expect(cache.get('A', initial.frame.revision)).toBeUndefined();
        time = 30_000;
        expect(cache.get('A', entry.frame.revision)).toBeUndefined();
      }
    }
  });

  it('rejects empty or overlapping unbased frames', async () => {
    const frame = await encodeFogLab({ width: 1, height: 1, pixels: Buffer.alloc(3) }, undefined, 'rectangle');
    expect(fogLabManifest.safeParse({ ...frame.manifest, parts: [] }).success).toBe(false);
    expect(fogLabManifest.safeParse({ ...frame.manifest, parts: [...frame.manifest.parts, ...frame.manifest.parts] }).success).toBe(false);
  });
});
