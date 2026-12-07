import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fogLabByteLimit, type FogLabManifest } from '@nri/contracts';
import { decodeFogLab } from './protectedFogLab';

const item = { id: '0:0:1:1', x: 0, y: 0, width: 1, height: 1, bytes: 1, sha256: '0'.repeat(64) };
const frame: FogLabManifest = { version: 1, revision: '1'.repeat(32), base: null, width: 1, height: 1, parts: [item] };
const decodeImage = vi.fn();

function response({ manifest = frame, data = new Uint8Array([0]), overrideLength }: {
  manifest?: FogLabManifest; data?: Uint8Array<ArrayBuffer>; overrideLength?: number;
} = {}) {
  const header = new TextEncoder().encode(JSON.stringify(manifest));
  const result = new Uint8Array(4 + header.length + data.length);
  new DataView(result.buffer).setUint32(0, header.length);
  result.set(header, 4);
  result.set(data, 4 + header.length);
  return new Response(result, { headers: { 'content-length': String(overrideLength ?? result.length) } });
}

describe('protected fog client rejects unsafe or incomplete updates', () => {
  beforeEach(() => { decodeImage.mockClear(); vi.stubGlobal('createImageBitmap', decodeImage); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('rejects oversized frames before reading the body', async () => {
    const packet = response({ overrideLength: fogLabByteLimit + 1 });
    const read = vi.spyOn(packet, 'arrayBuffer');
    await expect(decodeFogLab(packet, undefined, 'hybrid', () => {})).rejects.toThrow('packet length invalid');
    expect(read).not.toHaveBeenCalled();
  });

  it('rejects an update for a missing base', async () => {
    const packet = response({ manifest: { ...frame, base: '2'.repeat(32) } });
    await expect(decodeFogLab(packet, undefined, 'hybrid', () => {})).rejects.toThrow('base no longer available');
    expect(decodeImage).not.toHaveBeenCalled();
  });

  it('rejects misplaced tile coordinates even if the rectangle is in bounds', async () => {
    const packet = response({ manifest: { ...frame, base: '2'.repeat(32), width: 2,
      parts: [{ ...item, id: '1:0:1:1', x: 1 }] } });
    const previous = { revision: '2'.repeat(32), width: 2, height: 1, surfaces: new Map() };
    await expect(decodeFogLab(packet, previous, 'tiles-128', () => {})).rejects.toThrow('tile does not match the grid');
    expect(decodeImage).not.toHaveBeenCalled();
    expect(previous.surfaces.size).toBe(0);
  });

  it('rejects incomplete or corrupt part bytes before display', async () => {
    await expect(decodeFogLab(response({ data: new Uint8Array() }), undefined, 'hybrid', () => {}))
      .rejects.toThrow('parts length differs');
    await expect(decodeFogLab(response(), undefined, 'hybrid', () => {})).rejects.toThrow('checksum differs');
    expect(decodeImage).not.toHaveBeenCalled();
  });
});
