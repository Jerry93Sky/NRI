import assert from 'node:assert/strict';
import { inflateSync, deflateSync } from 'node:zlib';
import sharp from 'sharp';
import { fogCellBounds, fogCellIsSet, fogLayout, mergeFogMasks } from '../src/modules/fog/mask.js';
import { composeFogPixels, type LightShading } from '../src/modules/fog/raster.js';

type Layout = ReturnType<typeof fogLayout>;
type Raster = ReturnType<typeof composeFogPixels>;
type Grant = { scope: string; map: number; geometry: number; epoch: number };
type Layers = {
  grant: Grant; sequence: number; base: number; known: Buffer; visible: Buffer;
  discovery: Buffer | null; tones: Buffer;
};
type Cache = { grant: Grant; sequence: number; known: Buffer };
const fog = [22, 24, 26] as const;
const fogFill = Buffer.from(fog);

function sameGrant(a: Grant, b: Grant) {
  return a.scope === b.scope && a.map === b.map && a.geometry === b.geometry && a.epoch === b.epoch;
}

function encode(raster: Raster) {
  return sharp(raster.pixels, { raw: { width: raster.width, height: raster.height, channels: 3 } })
    .webp({ lossless: true, effort: 1, quality: 20 }).toBuffer();
}
async function decode(buffer: Buffer): Promise<Raster> {
  const { data: pixels, info } = await sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.channels, 3);
  return { pixels, width: info.width, height: info.height };
}

class AuthorizedLayers {
  private cache?: Cache;

  constructor(private layout: Layout, private source: Raster) {}

  async encode(grant: Grant, sequence: number, exploration: Buffer, current: Buffer, light: LightShading): Promise<Layers> {
    const { layout, source, cache } = this;
    assert.equal(exploration.length, layout.bytes);
    assert.equal(current.length, layout.bytes);
    const known = mergeFogMasks(exploration, current);
    const reuse = cache && sameGrant(cache.grant, grant) && sequence === cache.sequence + 1 &&
      cache.known.every((value, i) => (value & known[i]!) === value);
    const base = reuse ? cache.sequence : 0;
    const added = Buffer.from(known.map((value, i) => value & ~(reuse ? cache.known[i]! : 0)));
    const discovery = added.some(Boolean) ? await encode(composeFogPixels(layout, added, Buffer.alloc(layout.bytes), source)) : null;
    const tones = Buffer.alloc(layout.columns * layout.rows * 25);
    for (let i = 0; i < layout.columns * layout.rows; i++) {
      if (!fogCellIsSet(current, i)) continue;
      const bounds = fogCellBounds(layout, i % layout.columns, Math.floor(i / layout.columns));
      const tone = light({ x: (bounds.x + bounds.right) / 2, y: (bounds.y + bounds.bottom) / 2 });
      const { factors, monochrome } = Array.isArray(tone) ? { factors: tone, monochrome: false } : tone;
      factors.forEach((value, channel) => tones.writeDoubleLE(value, i * 25 + channel * 8));
      tones[i * 25 + 24] = Number(monochrome);
    }
    this.cache = { grant, sequence, known };
    return { grant, sequence, base, known, visible: current, discovery, tones: deflateSync(tones, { level: 1 }) };
  }
}

class LayerCompositor {
  private cache?: Cache;
  private remembered: Buffer;
  private pixelsToCells: Int32Array;

  constructor(private layout: Layout, private width: number, private height: number, sourceWidth: number, sourceHeight: number) {
    this.remembered = Buffer.alloc(width * height * 3, fogFill);
    this.pixelsToCells = new Int32Array(width * height).fill(-1);
    // Matches the existing raster boundary rule. A sample touching a neighbouring cell has no colour payload.
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const x = (px + 0.5) * layout.width / width;
        const y = (py + 0.5) * layout.height / height;
        const col = Math.floor(x / layout.cellSize);
        const row = Math.floor(y / layout.cellSize);
        const { x: left, y: top, right, bottom } = fogCellBounds(layout, col, row);
        const sx = Math.floor(x * sourceWidth / layout.width);
        const sy = Math.floor(y * sourceHeight / layout.height);
        if (sx * layout.width >= left * sourceWidth && (sx + 1) * layout.width <= right * sourceWidth &&
            sy * layout.height >= top * sourceHeight && (sy + 1) * layout.height <= bottom * sourceHeight)
          this.pixelsToCells[py * width + px] = row * layout.columns + col;
      }
    }
  }

  async draw(packet: Layers, grant: Grant): Promise<Buffer | null> {
    if (!sameGrant(packet.grant, grant)) return null;
    const { cache } = this;
    const same = cache && sameGrant(cache.grant, grant);
    if ((same && packet.sequence <= cache.sequence) || (packet.base && (!same || cache.sequence !== packet.base))) return null;
    const prior = packet.base && same ? cache.known : Buffer.alloc(this.layout.bytes);
    const tones = inflateSync(packet.tones, { maxOutputLength: this.layout.columns * this.layout.rows * 25 });
    const discovery = packet.discovery && await decode(packet.discovery);
    const remembered = packet.base ? Buffer.from(this.remembered) : Buffer.alloc(this.remembered.length, fogFill);
    const output = Buffer.alloc(remembered.length, fogFill);
    for (let pixel = 0; pixel < this.pixelsToCells.length; pixel++) {
      const cell = this.pixelsToCells[pixel]!;
      if (cell < 0 || !fogCellIsSet(packet.known, cell)) continue;
      const offset = pixel * 3;
      if (!fogCellIsSet(prior, cell) && discovery) discovery.pixels.copy(remembered, offset, offset, offset + 3);
      if (!fogCellIsSet(packet.visible, cell)) {
        for (let channel = 0; channel < 3; channel++)
          output[offset + channel] = Math.round(fog[channel]! + (remembered[offset + channel]! - fog[channel]!) * 0.4);
        continue;
      }
      const mono = tones[cell * 25 + 24] === 1;
      const gray = 0.2126 * remembered[offset]! + 0.7152 * remembered[offset + 1]! + 0.0722 * remembered[offset + 2]!;
      for (let channel = 0; channel < 3; channel++)
        output[offset + channel] = Math.round(Math.min(255, (mono ? gray : remembered[offset + channel]!) *
          tones.readDoubleLE(cell * 25 + (mono ? 1 : channel) * 8)));
    }
    this.remembered = remembered;
    this.cache = { grant, sequence: packet.sequence, known: packet.known };
    return output;
  }
}

const layout = fogLayout(640, 416);
function sourceImage(hiddenChanged = false): Raster {
  const { width, height } = layout;
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const x = i % width, y = Math.floor(i / width);
    pixels[i * 3] = hiddenChanged && x > width * 0.85 ? 233 : (x * 3 + y) % 256;
    pixels[i * 3 + 1] = (x + y * 2) % 256;
    pixels[i * 3 + 2] = (x * 2 + y * 3) % 256;
  }
  return { width, height, pixels };
}

function fixture(event: number, player: number) {
  const current = Buffer.alloc(layout.bytes);
  const known = Buffer.alloc(layout.bytes);
  const centre = 3 + Math.floor(event / 9) % 9;
  for (let y = 0; y < layout.rows; y++) for (let x = 0; x < layout.columns; x++) {
    const i = y * layout.columns + x;
    const bit = 1 << (i % 8);
    if (x < 6 + Math.min(7, Math.floor(event / 12)) && y >= player && y < player + 6) known[i >> 3]! |= bit;
    if (Math.abs(centre - x) <= 2 && y >= player + 1 && y < player + 5) current[i >> 3]! |= bit;
  }
  const shade: LightShading = ({ x }) => ({
    factors: [0.2 + ((event + Math.floor(x / 32)) % 10) / 10, event % 3 ? 0.7 : 0.9, 0.65],
    monochrome: event % 11 === 0,
  });
  return { current, known, shade };
}

function receiptBytes(packet: Layers) {
  const { grant, sequence, base } = packet;
  return Buffer.byteLength(JSON.stringify({ grant, sequence, base })) + packet.known.length + packet.visible.length +
    packet.tones.length + (packet.discovery?.length ?? 0);
}

async function verify() {
  const source = sourceImage();
  const original = new AuthorizedLayers(layout, source);
  const changed = new AuthorizedLayers(layout, sourceImage(true));
  const client = new LayerCompositor(layout, source.width, source.height, source.width, source.height);
  const grant = { scope: 'recipient-one', map: 1, geometry: 1, epoch: 1 };
  const alteredGrant = { ...grant, epoch: 2 };
  const first = fixture(0, 0);
  const frame = await original.encode(grant, 1, first.known, first.current, first.shade);
  assert.deepEqual(frame, await changed.encode(grant, 1, first.known, first.current, first.shade));
  assert.equal(await client.draw(frame, alteredGrant), null);
  const second = await original.encode(grant, 2, first.known, first.current, first.shade);
  assert.equal(second.discovery, null);
  assert.equal(await client.draw(second, grant), null);
  assert.deepEqual(await client.draw(frame, grant), composeFogPixels(layout, first.current, first.known, source, first.shade).pixels);
  assert.deepEqual(await client.draw(second, grant), composeFogPixels(layout, first.current, first.known, source, first.shade).pixels);
  assert.equal(await client.draw(frame, grant), null);
  const resync = await original.encode(alteredGrant, 1, first.known, first.current, first.shade);
  assert.equal(resync.base, 0);
  assert.deepEqual(await client.draw(resync, alteredGrant), composeFogPixels(layout, first.current, first.known, source, first.shade).pixels);
}

function stats(numbers: number[]) {
  const sorted = [...numbers].sort((a, b) => a - b);
  const at = (p: number) => Number(sorted[Math.ceil(sorted.length * p) - 1]!.toFixed(2));
  return { p50: at(0.5), p95: at(0.95), p99: at(0.99) };
}

async function run(mode: 'full' | 'separated', players: number, events: number) {
  const source = sourceImage();
  const senders = Array.from({ length: players }, () => new AuthorizedLayers(layout, source));
  const clients = senders.map(() => new LayerCompositor(layout, source.width, source.height, source.width, source.height));
  const endToEnd: number[] = [], server: number[] = [], sizes: number[] = [];
  let maxRss = process.memoryUsage().rss;
  let discoveries = 0;
  let parityChecks = 0;
  for (let event = 0; event < events; event++) {
    await Promise.all(senders.map(async (sender, player) => {
      const { known, current, shade } = fixture(event, player);
      const grant = { scope: 'viewer-' + player, map: 1, geometry: 1, epoch: 1 };
      const start = performance.now();
      if (mode === 'full') {
        const frame = await encode(composeFogPixels(layout, current, known, source, shade));
        server.push(performance.now() - start);
        sizes.push(frame.length);
        await decode(frame);
      } else {
        const packet = await sender.encode(grant, event + 1, known, current, shade);
        server.push(performance.now() - start);
        sizes.push(receiptBytes(packet));
        const pixels = await clients[player]!.draw(packet, grant);
        endToEnd.push(performance.now() - start);
        if (packet.discovery) discoveries++;
        if (event % 10 === 0) {
          assert.deepEqual(pixels, composeFogPixels(layout, current, known, source, shade).pixels);
          parityChecks++;
        }
        return;
      }
      endToEnd.push(performance.now() - start);
    }));
    maxRss = Math.max(maxRss, process.memoryUsage().rss);
  }
  return { mode, players, events, discoveries, parityChecks, serverMs: stats(server), totalMs: stats(endToEnd),
    payloadBytes: stats(sizes), sumBytes: sizes.reduce((a, b) => a + b, 0), processMaxRssMiB: Math.round(maxRss / 1048576) };
}

await verify();
if (process.argv.includes('--verify')) {
  console.log('Private raster parity, recipient grants, stale delivery and full reset verified.');
} else {
  const results = [];
  for (const players of [1, 2, 4, 6])
    for (let series = 0; series < 3; series++)
      for (const mode of series === 1 ? ['separated', 'full'] as const : ['full', 'separated'] as const)
        results.push({ series: series + 1, ...await run(mode, players, 100) });
  console.log(JSON.stringify({ node: process.version, width: layout.width, height: layout.height, results }, null, 2));
}
