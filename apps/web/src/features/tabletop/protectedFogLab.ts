import { fogLabByteLimit, fogLabHeaderLimit, fogLabManifest, type FogLabPart, type FogLabStrategy } from '@nri/contracts';

type Surface = { x: number; y: number; canvas: HTMLCanvasElement };
export type FogLabFrame = { revision: string; width: number; height: number; surfaces: Map<string, Surface> };
const frames = new Map<string, FogLabFrame>();

export function fogLabFrame(url: string) { return frames.get(url); }
export function retainFogLabFrame(frame: FogLabFrame) {
  const url = 'fog-lab:' + frame.revision;
  frames.set(url, frame);
  return url;
}
export function releaseFogLabFrame(url: string) { return frames.delete(url); }

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw Error('Fog lab surface unavailable');
  return { canvas, context };
}

async function decodePart(bytes: Uint8Array<ArrayBuffer>, part: FogLabPart) {
  const actual = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== part.sha256) throw Error('Fog lab checksum differs');
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }));
  try {
    if (image.width !== part.width || image.height !== part.height) throw Error('Fog lab dimensions differ');
    const tile = surface(part.width, part.height);
    tile.context.drawImage(image, 0, 0);
    return { x: part.x, y: part.y, canvas: tile.canvas };
  } finally { image.close(); }
}

export async function decodeFogLab(response: Response, previous: FogLabFrame | undefined, strategy: FogLabStrategy,
  onPayload: () => void): Promise<FogLabFrame> {
  const declaredBytes = Number(response.headers.get('content-length'));
  if (!Number.isInteger(declaredBytes) || declaredBytes <= 4 || declaredBytes > fogLabByteLimit) throw Error('Fog lab packet length invalid');
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== declaredBytes) throw Error('Fog lab packet length differs');
  onPayload();
  const headerBytes = new DataView(buffer).getUint32(0);
  if (headerBytes <= 0 || headerBytes > fogLabHeaderLimit || headerBytes + 4 > buffer.byteLength) throw Error('Fog lab header invalid');
  const json = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer, 4, headerBytes));
  const manifest = fogLabManifest.parse(JSON.parse(json));
  const { base, height, width, revision, parts } = manifest;
  if (base && (!previous || previous.revision !== base || previous.width !== width || previous.height !== height)) {
    throw Error('Fog lab base no longer available');
  }
  if (parts.reduce((sum, part) => sum + part.bytes, headerBytes + 4) !== buffer.byteLength) throw Error('Fog lab parts length differs');
  const tileSize = strategy.startsWith('tiles-') ? Number(strategy.slice(6)) : 0;
  if (tileSize && parts.some(part => part.x % tileSize || part.y % tileSize ||
    part.width !== Math.min(width - part.x, tileSize) || part.height !== Math.min(height - part.y, tileSize))) {
    throw Error('Fog lab tile does not match the grid');
  }
  let offset = headerBytes + 4;
  const decoded = await Promise.all(parts.map(part => {
    const data = new Uint8Array(buffer, offset, part.bytes);
    offset += part.bytes;
    return decodePart(data, part);
  }));
  const surfaces = new Map(base ? previous!.surfaces : []);
  if (tileSize) {
    for (const [index, part] of parts.entries()) surfaces.set(part.id, decoded[index]!);
  } else if (decoded.length) {
    const result = surface(width, height);
    for (const entry of surfaces.values()) result.context.drawImage(entry.canvas, entry.x, entry.y);
    for (const entry of decoded) result.context.drawImage(entry.canvas, entry.x, entry.y);
    surfaces.clear();
    surfaces.set('frame', { x: 0, y: 0, canvas: result.canvas });
  }
  return { revision, width, height, surfaces };
}

declare global {
  interface Window { __everdoorFogLab?: FogLabStrategy }
}
