import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';

const root = new URL('./art/', import.meta.url);
const filenames = ['dungeon.webp', 'forest-clearing.webp', 'forest-road.webp', 'tavern.webp', 'village.webp'];
const lines = (await readFile(new URL('SHA256SUMS', root), 'utf8')).trim().split(/\r?\n/u);
assert.deepEqual((await readdir(root)).filter(name => name.endsWith('.webp')).sort(), filenames);
assert.equal(lines.length, filenames.length);

const manifest = new Map();
for (const line of lines) {
  const entry = /^([0-9a-f]{64}) {2}([a-z-]+\.webp)$/u.exec(line);
  assert.ok(entry, 'Each artwork checksum must have one known WebP filename');
  const [, digest, filename] = entry;
  assert.ok(filenames.includes(filename) && !manifest.has(filename), 'Unexpected or duplicate artwork filename');
  manifest.set(filename, digest);
}
for (const filename of filenames) {
  const bytes = await readFile(new URL(filename, root));
  assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.get(filename), `${filename} checksum`);
}
console.log(`Verified ${filenames.length} original concept image checksums`);
