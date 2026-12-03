import { fogCellBounds, fogCellIsSet, type FogLayout } from './mask.js';
import type { ScenePoint } from '@nri/contracts/geometry';

const maxInputPixels = 16_777_216;
const maxOutputAxis = 1280;
const fogColor = [22, 24, 26] as const;
const openColor = [54, 59, 57] as const;
const channels = 3;

type Raster = { width: number; height: number; pixels: Buffer };
type LightShading = (point: ScenePoint) => [number, number, number];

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
  const pixels = Buffer.allocUnsafe(width * height * channels);
  const columns = axisSamples(width, layout.width, layout.cellSize, source?.width ?? width);
  const rows = axisSamples(height, layout.height, layout.cellSize, source?.height ?? height);
  const shades = new Map<number, ReturnType<LightShading>>();
  if (shade) {
    for (let row = 0; row < layout.rows; row++) {
      for (let column = 0; column < layout.columns; column++) {
        const index = row * layout.columns + column;
        if (!fogCellIsSet(visible, index)) continue;
        const { x, y, right, bottom } = fogCellBounds(layout, column, row);
        shades.set(index, shade({ x: (x + right) / 2, y: (y + bottom) / 2 }));
      }
    }
  }
  let destination = 0;
  for (const row of rows) {
    for (const column of columns) {
      const index = row.cell * layout.columns + column.cell;
      const isVisible = fogCellIsSet(visible, index);
      const isExplored = isVisible || fogCellIsSet(explored, index);
      const canSample = isExplored && (!source || (row.inside && column.inside));
      const strength = !isExplored ? 0 : isVisible ? 1 : 0.4;
      const sample = source ? (row.sample * source.width + column.sample) * channels : 0;
      for (let channel = 0; channel < channels; channel++) {
        const base = fogColor[channel]!;
        const unlit = source ? source.pixels[sample + channel]! : openColor[channel]!;
        const color = !canSample ? base : Math.min(255, unlit * (shades.get(index)?.[channel] ?? 1));
        pixels[destination++] = Math.round(base + (color - base) * strength);
      }
    }
  }
  return { width, height, pixels };
}

export async function renderFogRaster(layout: FogLayout, visible: Buffer, explored: Buffer, storagePath: string | null, shade?: LightShading) {
  const { default: sharp } = await import('sharp');
  let source: Raster | undefined;
  const knownPixels = visible.some(Boolean) || explored.some(Boolean);
  if (knownPixels && storagePath) {
    const { data: pixels, info } = await sharp(storagePath, { failOn: 'warning', limitInputPixels: maxInputPixels })
      .rotate().flatten({ background: { r: openColor[0], g: openColor[1], b: openColor[2] } })
      .toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.channels !== channels) throw new Error('Unsupported map raster');
    source = { width: info.width, height: info.height, pixels };
  }
  const composed = composeFogPixels(layout, visible, explored, source, shade);
  return sharp(composed.pixels, { raw: { width: composed.width, height: composed.height, channels } })
    .webp({ lossless: true, effort: 2 }).toBuffer();
}
