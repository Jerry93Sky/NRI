import { demo } from './atlas';
import { cell, edge, footprint, foundation, type Piece } from './world';

// The same map as the renderer. Convert tile edges to server scene pixels.
export function fordPlan() {
  const map = demo().layers[1],
    t = 64;
  const lines: {
    kind: 'WALL' | 'WINDOW' | 'DOOR';
    start: { x: number; y: number };
    end: { x: number; y: number };
  }[] = [];
  function line(x: number, y: number, a: number, b: number, kind: 'WALL' | 'WINDOW' | 'DOOR' = 'WALL') {
    const point = (x: number, y: number) => ({ x: Math.round((x + 15) * t), y: Math.round((y + 15) * t) });
    lines.push({ kind, start: point(x, y), end: point(a, b) });
  }
  for (const p of map)
    if (edge(p.kind))
      line(
        p.x,
        p.z,
        p.x + Number(!p.side),
        p.z + Number(p.side),
        p.kind === 'door' ? 'DOOR' : p.kind === 'window' ? 'WINDOW' : 'WALL',
      );
  const solid = (p: Piece) => foundation(p) || p.kind === 'water' || ['well', 'stall'].includes(p.kind);
  const area = new Set(map.filter(solid).flatMap(footprint).map(cell));
  const inside = (x: number, z: number) =>
    x >= -15 && x < 15 && z >= -15 && z < 15 && area.has(cell({ x, z }));
  for (const horizontal of [false, true]) {
    const at = (u: number, v: number) => (horizontal ? inside(u, v) : inside(v, u));
    for (let v = -14; v < 15; v++) {
      let start: number | undefined;
      for (let u = -15; u <= 15; u++) {
        if (at(u, v) !== at(u, v - 1)) {
          start ??= u;
          continue;
        }
        if (start !== undefined) {
          if (horizontal) line(start, v, u, v);
          else line(v, start, v, u);
          start = undefined;
        }
      }
    }
  }
  return lines;
}
