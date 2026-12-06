import type { ScenePoint, SceneVision } from '@nri/contracts/geometry';
import { fogAreaContains, fogAreaIntersects } from '../visibility/illumination.js';

const minimumCellSize = 32;
const maximumCellsPerAxis = 64;

export type FogLayout = ReturnType<typeof fogLayout>;

export function fogLayout(width: number, height: number) {
  const cellSize = Math.max(minimumCellSize, Math.ceil(Math.max(width, height) / maximumCellsPerAxis));
  const columns = Math.ceil(width / cellSize);
  const rows = Math.ceil(height / cellSize);
  return { width, height, cellSize, columns, rows, bytes: Math.ceil(columns * rows / 8) };
}

export function fogCellBounds(layout: FogLayout, column: number, row: number) {
  const x = column * layout.cellSize;
  const y = row * layout.cellSize;
  return { x, y, right: Math.min(layout.width, x + layout.cellSize), bottom: Math.min(layout.height, y + layout.cellSize) };
}

export function fogCellIsSet(mask: Buffer, index: number) {
  return ((mask[index >> 3] ?? 0) & 1 << (index & 7)) !== 0;
}

export function visibleFogCells(layout: FogLayout, sight: { canSeeFootprint(points: ScenePoint[]): boolean }) {
  const mask = Buffer.alloc(layout.bytes);
  for (let row = 0; row < layout.rows; row++) {
    for (let column = 0; column < layout.columns; column++) {
      const { x, y, right, bottom } = fogCellBounds(layout, column, row);
      if (!sight.canSeeFootprint([{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }])) continue;
      const index = row * layout.columns + column;
      const byte = index >> 3;
      mask[byte] = mask[byte]! | 1 << (index & 7);
    }
  }
  return mask;
}

export function mergeFogMasks(a: Buffer, b: Buffer) {
  if (a.length !== b.length) throw new RangeError('Exploration masks use different layouts');
  const merged = Buffer.allocUnsafe(a.length);
  for (let index = 0; index < a.length; index++) merged[index] = a[index]! | b[index]!;
  return merged;
}

export function applyFogAreas(layout: FogLayout, explored: Buffer, areas: NonNullable<SceneVision['fogAreas']>) {
  if (!areas.length) return explored;
  const mask = Buffer.from(explored);
  for (let row = 0; row < layout.rows; row++) {
    for (let column = 0; column < layout.columns; column++) {
      const { x, y, right, bottom } = fogCellBounds(layout, column, row);
      const corners = [{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }];
      const index = row * layout.columns + column;
      const byte = index >> 3;
      const bit = 1 << (index & 7);
      if (areas.some((area) => area.effect === 'HIDE' && fogAreaIntersects(area, corners))) mask[byte] = mask[byte]! & ~bit;
      else if (areas.some((area) => area.effect === 'REVEAL_EXPLORED' && fogAreaContains(area, corners))) mask[byte] = mask[byte]! | bit;
    }
  }
  return mask;
}

export function fogPathIsVisible(layout: FogLayout, visible: Buffer, start: ScenePoint, end: ScenePoint) {
  const { cellSize, columns, rows, width, height } = layout;
  const inside = ({ x, y }: ScenePoint) => x >= 0 && x <= width && y >= 0 && y <= height;
  if (!inside(start) || !inside(end)) return false;
  const columnAt = (x: number) => Math.min(columns - 1, Math.floor(x / cellSize));
  const rowAt = (y: number) => Math.min(rows - 1, Math.floor(y / cellSize));
  let column = columnAt(start.x);
  let row = rowAt(start.y);
  const lastColumn = columnAt(end.x);
  const lastRow = rowAt(end.y);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  const isVisible = (c: number, r: number) => c >= 0 && c < columns && r >= 0 && r < rows &&
    fogCellIsSet(visible, r * columns + c);

  // Traverse the authorized grid, including both orthogonal neighbors at a corner crossing.
  // A light cannot connect two visible islands through a cell whose contents were withheld.
  while (true) {
    if (!isVisible(column, row)) return false;
    if (column === lastColumn && row === lastRow) return true;
    const crossingX = column === lastColumn ? Infinity : ((column + (stepX > 0 ? 1 : 0)) * cellSize - start.x) / dx;
    const crossingY = row === lastRow ? Infinity : ((row + (stepY > 0 ? 1 : 0)) * cellSize - start.y) / dy;
    if (crossingX === crossingY && (!isVisible(column + stepX, row) || !isVisible(column, row + stepY))) return false;
    if (crossingX <= crossingY) column += stepX;
    if (crossingY <= crossingX) row += stepY;
  }
}
