import { describe, expect, it } from 'vitest';
import { createSceneSight } from '../visibility/sight.js';
import type { VisionBlocker } from '../geometry/lineOfSight.js';
import { fogCellIsSet, fogLayout, fogPathIsVisible, mergeFogMasks, visibleFogCells } from './mask.js';
import { createLightShading } from '../geometry/lightShading.js';
import { composeFogPixels } from './raster.js';

describe('eligible exploration cells', () => {
  it('uses the exact full footprint and rejects a short interior blocker', () => {
    const layout = fogLayout(96, 32);
    const obstacle: VisionBlocker = { id: 'secret', start: { x: 65, y: 12 }, end: { x: 65, y: 20 },
      kind: 'DOOR', doorState: 'CLOSED', blocksVision: true, visibility: 'SECRET' };
    const source = [{ origin: { x: 16, y: 16 }, radius: 100 }];
    const closed = visibleFogCells(layout, createSceneSight(layout, source, [obstacle]));
    const open = visibleFogCells(layout, createSceneSight(layout, source, [{ ...obstacle, doorState: 'OPEN' }]));
    expect([0, 1, 2].map((cell) => fogCellIsSet(closed, cell))).toEqual([true, true, false]);
    expect([0, 1, 2].map((cell) => fogCellIsSet(open, cell))).toEqual([true, true, true]);
  });

  it('unions monotone byte masks without modifying either input', () => {
    const a = Buffer.from([1, 16]);
    const b = Buffer.from([6, 8]);
    expect(mergeFogMasks(a, b)).toEqual(Buffer.from([7, 24]));
    expect(mergeFogMasks(b, a)).toEqual(Buffer.from([7, 24]));
    expect(a).toEqual(Buffer.from([1, 16]));
    expect(b).toEqual(Buffer.from([6, 8]));
  });

  it('bounds mask size and clips edge cells to scene bounds', () => {
    const largest = fogLayout(16_384, 16_384);
    expect(largest).toMatchObject({ rows: 64, columns: 64, bytes: 512 });
    const layout = fogLayout(65, 50);
    const sight = createSceneSight(layout, [{ origin: { x: 0, y: 0 }, radius: 90 }], []);
    expect(visibleFogCells(layout, sight)).toEqual(Buffer.from([63]));
  });

  it('keeps light identical across disconnected visible islands with or without a secret wall between them', () => {
    const layout = fogLayout(256, 256);
    const start = { x: 48, y: 48 };
    const end = { x: 208, y: 48 };
    const sources = [{ origin: start, radius: 45 }, { origin: end, radius: 45 }];
    const hiddenWall: VisionBlocker = { id: 'secret', start: { x: 128, y: 40 }, end: { x: 128, y: 56 },
      kind: 'WALL', doorState: null, blocksVision: true, visibility: 'SECRET' };
    const plain = visibleFogCells(layout, createSceneSight(layout, sources, []));
    const withWall = visibleFogCells(layout, createSceneSight(layout, sources, [hiddenWall]));
    expect(plain.equals(withWall)).toBe(true);
    for (const mask of [plain, withWall]) {
      expect(fogPathIsVisible(layout, mask, start, start)).toBe(true);
      expect(fogPathIsVisible(layout, mask, end, end)).toBe(true);
      const shade = createLightShading(layout, { ambient: 'NIGHT', lights: [
        { id: '580407f2-d810-41a3-a3fc-e55ad53a552d', position: start, radius: 220, intensity: 1, tint: '#ffffff' },
      ] }, [], (point) => fogPathIsVisible(layout, mask, point, point),
      (origin, point) => fogPathIsVisible(layout, mask, origin, point));
      expect(shade(start)).toEqual([1.25, 1.25, 1.25]);
      expect(shade(end)).toEqual([0.3, 0.3, 0.3]);
    }
  });
});

describe('separation of raster pixels', () => {
  const layout = fogLayout(96, 32);
  const pixel = (raster: ReturnType<typeof composeFogPixels>, x: number) => [...raster.pixels.subarray(x * 3, x * 3 + 3)];

  it('returns map colors only from the authorized cells and keeps unseen cells opaque', () => {
    const source = { width: 3, height: 1, pixels: Buffer.from([240, 1, 8, 205, 160, 15, 5, 245, 100]) };
    const image = composeFogPixels(layout, Buffer.from([1]), Buffer.from([2]), source);
    expect(pixel(image, 16)).toEqual([240, 1, 8]);
    expect(pixel(image, 48)).toEqual([95, 78, 22]);
    expect(pixel(image, 80)).toEqual([22, 24, 26]);
  });

  it('does not sample a source pixel straddling a private cell edge', () => {
    const source = { width: 2, height: 1, pixels: Buffer.from([255, 0, 0, 0, 255, 0]) };
    const image = composeFogPixels(layout, Buffer.from([1]), Buffer.from([0]), source);
    for (let x = 0; x < 96; x++) expect(pixel(image, x)).toEqual([22, 24, 26]);
  });

  it('applies light only to currently visible pixels', () => {
    const source = { width: 3, height: 1, pixels: Buffer.from([240, 1, 8, 205, 160, 15, 5, 245, 100]) };
    const shaded = composeFogPixels(layout, Buffer.from([1]), Buffer.from([2]), source, () => [0.5, 0.5, 0.5]);
    expect(pixel(shaded, 16)).toEqual([120, 1, 4]);
    expect(pixel(shaded, 48)).toEqual([95, 78, 22]);
    expect(pixel(shaded, 80)).toEqual([22, 24, 26]);
  });
});
