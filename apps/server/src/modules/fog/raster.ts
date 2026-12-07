import { fogCellBounds, fogCellIsSet, type FogLayout } from './mask.js';
import type { ScenePoint } from '@nri/contracts/geometry';
import type { FogProfile } from './profiling.js';

const maxInputPixels = 16_777_216;
const maxOutputAxis = 1280;
const fogColor = [22, 24, 26] as const;
const openColor = [54, 59, 57] as const;
const channels = 3;
const decodedMapBudget = 32 * 1024 * 1024;
const decodedMapLifetime = 30_000;

export type Raster = { width: number; height: number; pixels: Buffer };
type ColorFactors = [number, number, number];
export type LightShading = (point: ScenePoint) => ColorFactors | { factors: ColorFactors; monochrome: boolean };
const decodedMaps = new Map<string, { image: Raster; expires: number }>();
let decodedMapBytes = 0;

function discardMap(path: string) {
  const entry = decodedMaps.get(path);
  if (!entry) return;
  decodedMapBytes -= entry.image.pixels.length;
  decodedMaps.delete(path);
}

async function decodeMap(path: string, sharp: typeof import('sharp').default): Promise<Raster> {
  // Asset uploads use immutable, randomly keyed file paths. Unmasked pixels stay in server memory.
  const entry = decodedMaps.get(path);
  if (entry && entry.expires > performance.now()) return entry.image;
  discardMap(path);
  const { data: pixels, info } = await sharp(path, { failOn: 'warning', limitInputPixels: maxInputPixels })
    .rotate().flatten({ background: { r: openColor[0], g: openColor[1], b: openColor[2] } })
    .toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== channels) throw new Error('Unsupported map raster');
  const image = { width: info.width, height: info.height, pixels };
  if (pixels.length > decodedMapBudget) return image;
  discardMap(path);
  while (decodedMapBytes + pixels.length > decodedMapBudget) {
    const oldest = decodedMaps.keys().next();
    if (oldest.done) break;
    discardMap(oldest.value);
  }
  decodedMaps.set(path, { image, expires: performance.now() + decodedMapLifetime });
  decodedMapBytes += pixels.length;
  return image;
}

function axisSamples(outputSize: number, sceneSize: number, cellSize: number, sourceSize: number) {
  return Array.from({ length: outputSize }, (_, index) => {
    const position = (index + 0.5) * sceneSize / outputSize;
    const cell = Math.floor(position / cellSize);
    const sample = Math.floor(position * sourceSize / sceneSize);
    // Keep the entire mapped source pixel inside the authorized cell. Interpolation could include a secret pixel.
    const inside = sample * sceneSize >= cell * cellSize * sourceSize &&
      (sample + 1) * sceneSize <= Math.min((cell + 1) * cellSize, sceneSize) * sourceSize;
    return { cell, sample, inside };
  });
}

export function composeFogPixels(layout: FogLayout, visible: Buffer, explored: Buffer, source?: Raster, shade?: LightShading): Raster {
  const scale = Math.min(1, maxOutputAxis / Math.max(layout.width, layout.height));
  const width = Math.max(1, Math.round(layout.width * scale));
  const height = Math.max(1, Math.round(layout.height * scale));
  const pixels = Buffer.alloc(width * height * channels, Buffer.from(fogColor));
  const columns = axisSamples(width, layout.width, layout.cellSize, source?.width ?? width);
  const rows = axisSamples(height, layout.height, layout.cellSize, source?.height ?? height);
  // Bucket the same centre samples as the original raster, without iterating over private pixels.
  const group = (samples: ReturnType<typeof axisSamples>, count: number) => {
    const groups = Array.from({ length: count }, () => [] as { output: number; sample: number }[]);
    samples.forEach(({ cell, inside, sample }, output) => {
      if (!source || inside) groups[cell]!.push({ output, sample });
    });
    return groups;
  };
  const columnsByCell = group(columns, layout.columns);
  const rowsByCell = group(rows, layout.rows);
  for (let row = 0; row < layout.rows; row++) {
    for (let column = 0; column < layout.columns; column++) {
      const index = row * layout.columns + column;
      const isVisible = fogCellIsSet(visible, index);
      if (!isVisible && !fogCellIsSet(explored, index)) continue;
      const { x, y, right, bottom } = fogCellBounds(layout, column, row);
      const tone = isVisible && shade ? shade({ x: (x + right) / 2, y: (y + bottom) / 2 }) : undefined;
      const factors = Array.isArray(tone) ? tone : tone?.factors;
      const monochrome = !Array.isArray(tone) && tone?.monochrome;
      const strength = isVisible ? 1 : 0.4;
      for (const scanline of rowsByCell[row]!) {
        const outputRow = scanline.output * width * channels;
        const sourceRow = source ? scanline.sample * source.width * channels : 0;
        for (const point of columnsByCell[column]!) {
          const output = outputRow + point.output * channels;
          const sample = sourceRow + point.sample * channels;
          const sourcePixels = source?.pixels;
          const gray = monochrome && sourcePixels ? .2126 * sourcePixels[sample]! + .7152 * sourcePixels[sample + 1]! +
            .0722 * sourcePixels[sample + 2]! : undefined;
          for (let channel = 0; channel < channels; channel++) {
            const base = fogColor[channel]!;
            const unlit = gray ?? sourcePixels?.[sample + channel] ?? openColor[channel]!;
            const factor = factors?.[monochrome ? 1 : channel] ?? 1;
            const color = Math.min(255, unlit * factor);
            pixels[output + channel] = Math.round(base + (color - base) * strength);
          }
        }
      }
    }
  }
  return { width, height, pixels };
}

export async function renderFogPixels(layout: FogLayout, visible: Buffer, explored: Buffer, storagePath: string | null, shade?: LightShading, profile?: FogProfile) {
  const { default: sharp } = await import('sharp');
  const knownPixels = visible.some(Boolean) || explored.some(Boolean);
  const source = knownPixels && storagePath ? await decodeMap(storagePath, sharp) : undefined;
  profile?.mark('decodeMap');
  const composed = composeFogPixels(layout, visible, explored, source, shade);
  profile?.mark('composePixels');
  return composed;
}

export async function renderFogRaster(...args: Parameters<typeof renderFogPixels>) {
  const { default: sharp } = await import('sharp');
  const composed = await renderFogPixels(...args);
  // In lossless WebP this quality value controls compression effort. RGB values stay exact.
  const encoded = await sharp(composed.pixels, { raw: { width: composed.width, height: composed.height, channels } })
    .webp({ lossless: true, effort: 1, quality: 20 }).toBuffer();
  args[5]?.mark('encodeWebp');
  return encoded;
}
