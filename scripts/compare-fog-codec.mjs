import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { composeFogPixels } from '../apps/server/dist/modules/fog/raster.js';
import { fogLayout } from '../apps/server/dist/modules/fog/mask.js';

const require = createRequire(new URL('../apps/server/package.json', import.meta.url));
const sharp = require('sharp');
const [output] = process.argv.slice(2);
assert.ok(output, 'Pass a local JSON output path');
const artwork = fileURLToPath(new URL('../prototypes/rebuild-r1/art/greyhaven.webp', import.meta.url));
const { data: pixels, info } = await sharp(artwork).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const layout = fogLayout(2048, 2048);
const mask = (x, y, radius) => {
  const buffer = Buffer.alloc(layout.bytes);
  for (let cell = 0; cell < layout.columns * layout.rows; cell++) {
    if (Math.hypot(cell % layout.columns - x, Math.floor(cell / layout.columns) - y) < radius) {
      buffer[cell >> 3] |= 1 << (cell & 7);
    }
  }
  return buffer;
};
const frames = [[18, 19, 13], [21, 28, 16], [27, 21, 20], [28, 26, 22]].map(([x, y, radius]) => composeFogPixels(
  layout, mask(x, y, radius), mask(25, 23, 24), { width: info.width, height: info.height, pixels },
  point => point.x < 970 ? [0.76, 0.62, 0.48] : { factors: [0.63, 0.63, 0.63], monochrome: true },
));
const codecs = {
  webp1: image => image.webp({ lossless: true, effort: 1 }),
  webp1Quality20: image => image.webp({ lossless: true, effort: 1, quality: 20 }),
  webp1Quality40: image => image.webp({ lossless: true, effort: 1, quality: 40 }),
  webp0: image => image.webp({ lossless: true, effort: 0 }),
  webp0Quality40: image => image.webp({ lossless: true, effort: 0, quality: 40 }),
  png1: image => image.png({ compressionLevel: 1, adaptiveFiltering: false }),
};
const attempts = [];
for (let repeat = 0; repeat < 3; repeat++) {
  const entries = Object.entries(codecs);
  for (const [frameIndex, frame] of frames.entries()) {
    for (const [name, encode] of entries.slice(repeat).concat(entries.slice(0, repeat))) {
      const start = performance.now();
      const buffer = await encode(sharp(frame.pixels, { raw: { width: frame.width, height: frame.height, channels: 3 } })).toBuffer();
      const ms = performance.now() - start;
      const decoded = await sharp(buffer).raw().toBuffer();
      assert.deepEqual(decoded, frame.pixels, `Decoded ${name} pixels differ from the authorized raster`);
      attempts.push({ frame: frameIndex, repeat, name, ms, bytes: buffer.length });
    }
  }
}
await writeFile(output, JSON.stringify({ fixture: 'synthetic Greyhaven fog rasters', attempts }, null, 2) + '\n');
