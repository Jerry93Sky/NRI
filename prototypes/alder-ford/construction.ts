import { cell, edge, key, outside, sides, type Piece, type Point } from './world';

// Join a new rectangular wing to existing floor without touching internal partitions.
export function extend(previous: Piece[], next: Piece[], stone: boolean) {
  const old = new Set(previous.filter((p) => p.kind === 'wood').map(cell));
  const floor = next.filter((p) => p.kind === 'wood');
  const ids = new Set(floor.map(cell));
  const keep = next.filter((p) => {
    if (!edge(p.kind)) return true;
    const [a, b] = sides(p).map(cell);
    return !ids.has(a) || !ids.has(b) || old.has(a) === old.has(b);
  });
  const borders = new Set(keep.filter((p) => edge(p.kind)).map(key));
  for (const p of floor) {
    if (old.has(cell(p))) continue;
    for (const [x, z, side] of [
      [p.x, p.z, false],
      [p.x, p.z, true],
      [p.x + 1, p.z, true],
      [p.x, p.z + 1, false],
    ] as const) {
      const wall: Piece = { x, z, side, kind: 'wall', stone };
      if (!borders.has(key(wall)) && sides(wall).some((q) => !ids.has(cell(q)))) keep.push(wall);
    }
  }
  return keep;
}
export function line(start: Piece, end: Point, stone: boolean) {
  const vertical = start.side;
  const first = vertical ? start.z : start.x;
  const last = Math.min(14, Math.max(-15, Math.floor(vertical ? end.z : end.x)));
  const result: Piece[] = [];
  for (let a = Math.min(first, last); a <= Math.max(first, last); a++) {
    const wall = { ...start, x: vertical ? start.x : a, z: vertical ? a : start.z, stone };
    if (sides(wall).some((p) => !outside(p))) result.push(wall);
  }
  return result;
}
export function wallRun(map: Piece[], stroke: Piece[]) {
  const next = new Map(map.map((p) => [key(p), p]));
  for (const p of stroke) {
    const prev = next.get(key(p));
    if (!prev || prev.kind === 'wall') next.set(key(p), p);
  }
  return [...next.values()];
}
