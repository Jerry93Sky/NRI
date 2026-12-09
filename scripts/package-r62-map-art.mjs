import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../apps/server/package.json', import.meta.url));
const sharp = require('sharp');
const variants = new URL('../apps/server/assets/map-media/', import.meta.url);
const prototypes = new URL('../prototypes/map-studio-rebuild/art/materials/', import.meta.url);
const config = JSON.parse(await readFile(process.argv[2], 'utf8'));
const index = JSON.parse(await readFile(new URL('index.json', variants), 'utf8'));
const origins = JSON.parse(await readFile(new URL('R62_PROVENANCE.json', variants), 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return '{}';
}));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const identifier = stem => index.find(entry => entry.files.top.file === stem + '.top.webp')?.id ?? randomUUID();

async function cropSprite(path, part, contact) {
  const { width, height } = await sharp(path).metadata();
  const split = Math.floor(width / 2);
  const x = part === 'right' ? split : 0;
  const w = part === 'full' ? width : part === 'right' ? width - split : split;
  const { data } = await sharp(path).extract({ left: x, top: 0, width: w, height }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = w, top = height, right = 0, bottom = 0, solid = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < w; x++) {
    const channel = (y * w + x) * 4 + 3;
    if (data[channel] < 16) data[channel] = 0;
    if (data[channel] < 64) continue;
    solid++;
    left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  assert(solid > w * height * .02 && solid < w * height * .80, 'Expected one isolated silhouette on alpha');
  const box = { left, top, width: right - left + 1, height: bottom - top + 1 };
  const maxH = Math.min(256, Math.floor(256 * .64 / contact), Math.floor(256 * .33 / (1 - contact)));
  const result = await sharp(data, { raw: { width: w, height, channels: 4 } }).extract(box)
    .resize({ width: 276, height: maxH, fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
  const image = await sharp({ create: { width: 288, height: 256, channels: 4, background: '#00000000' } })
    .composite([{ input: result.data, left: Math.floor((288 - result.info.width) / 2), top: Math.round(256 * .66 - result.info.height * contact) }])
    .webp({ quality: 87, alphaQuality: 99 }).toBuffer();
  assert(image.length < 45 * 1024);
  return image;
}

async function emit(stem, record, images, provenance) {
  const files = {};
  for (const [view, image] of Object.entries(images)) {
    const file = stem + '.' + view + '.webp';
    files[view] = { file, sha256: hash(image) };
  }
  const id = identifier(stem);
  const existing = index.find(entry => entry.id === id);
  const next = { id, version: 1, ...record, files };
  assert(!existing || JSON.stringify(existing) === JSON.stringify(next), 'Previously published asset versions cannot change');
  if (!existing) {
    for (const [view, image] of Object.entries(images)) await writeFile(new URL(files[view].file, variants), image);
    index.push(next);
  }
  origins[id] = { stem, ...provenance, files };
}

for (const [stem, [name,nameRu,category,width,depth,elevation,tags,contact]] of Object.entries(config.props)) {
  const source = config.provenance[stem];
  const top = source.top ?? source.source;
  await emit(stem, { name, nameRu, category, tags, kind: 'PROP', rights: 'OWNED', width, depth, elevation, anchorX: .5, anchorY: .66 }, {
    top: await cropSprite(top, source.top ? 'full' : 'left', .5),
    dimetric: await cropSprite(source.source, 'right', contact),
  }, { generator: 'OpenAI ImageGen', prompt: source.prompt, sourceSha256: hash(await readFile(source.source)),
    ...(source.top && { topPrompt: source.topPrompt, topSourceSha256: hash(await readFile(source.top)) }),
    fit: { baseAnchor: [.5, .66], dimetricFootContactInCrop: contact } });
}

for (const [stem,[name,nameRu,category,tags]] of Object.entries(config.materials)) {
  const source = new URL(stem + '.v1.webp', prototypes);
  const image = await sharp(fileURLToPath(source)).resize(320, 320).webp({ quality: 80 }).toBuffer();
  assert(image.length < 48 * 1024);
  await emit('r62-' + stem, { name, nameRu, category, tags, kind: 'MATERIAL', rights: 'OWNED',
    width: 192, depth: 192, elevation: 0 }, { top: image }, { generator: 'OpenAI ImageGen',
    source: 'prototypes/map-studio-rebuild/art/materials/' + stem + '.v1.webp', sourceSha256: hash(await readFile(source)) });
}

await writeFile(new URL('index.json', variants), JSON.stringify(index, null, 2) + '\n');
await writeFile(new URL('R62_PROVENANCE.json', variants), JSON.stringify(origins, null, 2) + '\n');
console.log(Object.keys(config.props).length + Object.keys(config.materials).length + ' artwork definitions checked');
