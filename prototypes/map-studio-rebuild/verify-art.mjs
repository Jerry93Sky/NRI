import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { isMaterialFile, materialReference, materials } from './materials.mjs';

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

const materialRoot = new URL('materials/', root);
const references = materials.map(materialReference);
assert.ok(materials.length > 0);
assert.equal(new Set(references).size, references.length, 'Material revisions in the catalog must be unique');
const textureFiles = materials.flatMap(material => [material.file, material.thumbnail.file]).sort();
assert.equal(new Set(textureFiles).size, textureFiles.length);
assert.deepEqual((await readdir(materialRoot)).filter(filename => filename.endsWith('.webp')).sort(), textureFiles);
for (const material of materials) {
  assert.match(material.id, /^[a-z][a-z-]+$/u);
  assert.ok(Number.isInteger(material.version) && material.version > 0);
  assert.ok(material.label);
  assert.ok(material.slots.length && material.slots.every(slot => ['floor', 'ground', 'roof'].includes(slot)));
  assert.deepEqual(material.projections, ['2D', '2.5D']);
  assert.equal(material.anchor, 'world-origin');
  assert.equal(material.perspective, 'orthographic-surface');
  assert.equal(material.worldCells.length, 2);
  assert.ok(material.worldCells.every(cells => Number.isInteger(cells) && cells > 0));
  assert.match(material.sourceSha256, /^[0-9a-f]{64}$/u);
  assert.equal(material.file, `${material.id}.v${material.version}.webp`);
  assert.equal(material.thumbnail.file, `${material.id}.v${material.version}.thumb.webp`);
  assert.deepEqual(material.resolution, [512, 512]);
  assert.deepEqual(material.thumbnail.resolution, [192, 192]);
  for (const asset of [material, material.thumbnail]) {
    assert.ok(isMaterialFile(`art/materials/${asset.file}`));
    const bytes = await readFile(new URL(asset.file, materialRoot));
    assert.equal(bytes.byteLength, asset.bytes);
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP');
    assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256, `${asset.file} checksum`);
  }
}
assert.ok(!isMaterialFile('art/materials/PROMPTS.md'));
console.log(`Verified ${materials.length} versioned tiles and ${materials.length} thumbnails`);
