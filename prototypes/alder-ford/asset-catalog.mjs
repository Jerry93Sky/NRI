// Source fingerprints are independent of Git line-ending settings. No campaign files are read.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const read = (p) => readFileSync(p, 'utf8').replaceAll('\r\n', '\n');
const digest = (b) => createHash('sha256').update(b).digest('hex');
const sizes = read('SCALE.md')
  .split('\n')
  .map((l) => l.split('|').map((v) => v.trim()));
const manifest = read('materials/SHA256SUMS').trim();
for (const line of manifest.split('\n')) {
  const [hash, file] = line.split(/\s+/);
  assert.match(file, /^[\w.-]+$/);
  assert.equal(digest(readFileSync('materials/' + file)), hash, file);
}
const entries = [
  ['wall', 'architecture', 'architecture.ts', 'wall'],
  ['chair', 'furniture', 'furniture.ts', 'chair'],
  ['oak', 'vegetation', 'grove.ts', 'oak'],
  ['mira', 'character', 'anatomy.ts', null],
  ['horse', 'animal', 'herd.ts', null],
].map(([key, category, source, classic]) => {
  const [, id, name, , width, height, depth] = sizes.find((r) => r[1] === key);
  const metres = [width, height, depth].map(Number);
  assert.ok(metres.every((n) => n > 0));
  return {
    id: 'ford.' + id,
    version: 1,
    category,
    name,
    metres,
    source,
    classicCandidate: classic,
    provenance: 'materials/README.md',
    rights: key === 'mira' ? 'original + MakeHuman CC0' : 'original geometry',
    collision: 'server scene only',
    sha256: digest(read(source) + '\n' + manifest),
  };
});
const target = 'asset-catalog.json';
const value = JSON.stringify(entries, null, 2) + '\n';
if (process.argv.includes('--write')) writeFileSync(target, value);
else assert.equal(read(target), value, 'Review source and dimensions before publishing a new revision');
console.log(entries.length, 'asset records and material hashes verified');
