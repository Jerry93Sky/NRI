import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { fogCellBounds, fogCellIsSet, mergeFogMasks, type FogLayout } from './mask.js';
import { composeFogPixels, decodeMap, type LightShading } from './raster.js';

type Base = { receipt: string; key: string; known: Buffer; expires: number };
const bases = new Map<string, Base>();

/** The renderer is called only inside the normal fog service, which validates access again before publication. */
export function prepareLayeredFog(scope: string, requestedBase: string | null) {
  let proposed: Base | undefined;
  async function render(layout: FogLayout, current: Buffer, explored: Buffer, storage: string | null, shade?: LightShading) {
    const key = JSON.stringify([layout.width, layout.height, layout.cellSize, storage]);
    const known = mergeFogMasks(current, explored);
    const previous = bases.get(scope);
    const prior = previous?.receipt === requestedBase && previous?.key === key && previous.expires > Date.now() &&
      previous.known.every((bits, i) => (bits & known[i]!) === bits) ? previous : undefined;
    const added = Buffer.from(known.map((bits, i) => bits & ~(prior?.known[i] ?? 0)));
    const scale = Math.min(1, 1280 / Math.max(layout.width, layout.height));
    const width = Math.max(1, Math.round(layout.width * scale));
    const height = Math.max(1, Math.round(layout.height * scale));
    let discovery = '';
    if (added.some(Boolean)) {
      const source = storage ? await decodeMap(storage, sharp) : undefined;
      const alpha = new Uint8Array(width * height);
      const unlit = composeFogPixels(layout, added, Buffer.alloc(layout.bytes), source, undefined, alpha);
      const rgba = Buffer.alloc(width * height * 4);
      for (let i = 0; i < alpha.length; i++) {
        if (!alpha[i]) continue;
        unlit.pixels.copy(rgba, i * 4, i * 3, i * 3 + 3);
        rgba[i * 4 + 3] = 255;
      }
      discovery = (await sharp(rgba, { raw: { width, height, channels: 4 } })
        .webp({ lossless: true, effort: 1, quality: 20 }).toBuffer()).toString('base64');
    }
    const tones: [number, number, number, number, boolean][] = [];
    if (shade) for (let i = 0; i < layout.columns * layout.rows; i++) {
      if (!fogCellIsSet(current, i)) continue;
      const { x, y, right, bottom } = fogCellBounds(layout, i % layout.columns, Math.floor(i / layout.columns));
      const tone = shade({ x: (x + right) / 2, y: (y + bottom) / 2 });
      const { factors, monochrome } = Array.isArray(tone) ? { factors: tone, monochrome: false } : tone;
      if (monochrome || factors.some(value => value !== 1)) tones.push([i, ...factors, monochrome && Boolean(storage)]);
    }
    proposed = { receipt: randomUUID(), key, known, expires: Date.now() + 15_000 };
    return Buffer.from(JSON.stringify({
      receipt: proposed.receipt, base: prior?.receipt ?? null, width, height, layout,
      known: known.toString('base64'), visible: current.toString('base64'), discovery, tones,
    }));
  }
  return { render, commit: () => {
    if (!proposed) return;
    if (bases.size >= 24) {
      const first = bases.keys().next();
      if (!first.done) bases.delete(first.value);
    }
    bases.set(scope, proposed);
  } };
}
