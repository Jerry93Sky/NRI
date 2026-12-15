import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const sharp = createRequire(resolve('apps/server/package.json'))('sharp');
// Keep the full resolution and tile positions used for landmark sampling.
for (const suffix of ['f', 'm', 'fb', 'mb', 'fc', 'mc']) {
  const name = 'lineage-' + suffix;
  const atlas = sharp('docs/art/character-reference/r94/' + name + '.png');
  const { width, height } = await atlas.metadata();
  if (width !== 1536 || height !== 1024) throw Error('Unexpected face atlas dimensions for ' + name);
  await atlas.webp({ quality: 95, effort: 5 }).toFile('prototypes/player-creator/' + name + '.webp');
}
