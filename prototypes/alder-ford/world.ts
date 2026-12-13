export type Point = { x: number; z: number };
export type Kind = 'wall' | 'door' | 'window' | 'table' | 'barrel' | 'chest' | 'lamp';
export type Piece = Point & { kind: Kind; side: boolean };
export const edge = (k: string) => ['wall', 'door', 'window'].includes(k);
export const key = (p: Piece) => p.x + ':' + p.z + ':' + (edge(p.kind) ? (p.side ? 'v' : 'h') : 'p');
export function inn() {
  const out: Piece[] = [];
  function put(x: number, z: number, kind: Kind, side = false) {
    out.push({ x, z, kind, side });
  }
  for (let x = -9; x < -2; x++) {
    put(x, 0, x === -5 ? 'door' : [-8, -3].includes(x) ? 'window' : 'wall');
    put(x, -6, x % 3 === 0 ? 'window' : 'wall');
  }
  for (let z = -6; z < 0; z++) for (const x of [-9, -2]) put(x, z, z === -3 ? 'window' : 'wall', true);
  put(-8, -5, 'chest');
  put(-6, -4, 'table');
  put(-8, -2, 'table');
  put(-3, -5, 'barrel');
  put(-3, -4, 'barrel');
  put(-6, -1, 'lamp');
  return out;
}
export const same = (a: Point, b: Point) => a.x === b.x && a.z === b.z;
export const inside = ({ x, z }: Point) => x >= -9 && x < -2 && z >= -6 && z < 0;
export const dist = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
export const sides = (p: Piece) =>
  edge(p.kind)
    ? [
        { x: p.x, z: p.z },
        { x: p.x - Number(p.side), z: p.z - Number(!p.side) },
      ]
    : neighbors(p);
const neighbors = ({ x, z }: Point) => [
  { x: x - 1, z },
  { x: x + 1, z },
  { x, z: z - 1 },
  { x, z: z + 1 },
];
export const land = ({ x, z }: Point) =>
  x >= -11 &&
  x < 11 &&
  z >= -7 &&
  z < 7 &&
  (x < 1 || x >= 5 || (z >= 1 && z < 4)) &&
  !(x >= 6 && x < 10 && z >= -6 && z < 0);
export function route(start: Point, goals: Point[], pieces: Piece[], open: Set<string>, blocked: Point[]) {
  const walls = new Set(pieces.filter((p) => edge(p.kind) && !open.has(key(p))).map(key));
  const queue = [[start]],
    seen = new Set([start.x + ',' + start.z]);
  for (const trail of queue) {
    const cur = trail.at(-1)!;
    if (goals.some((p) => same(p, cur))) return trail.slice(1);
    for (const p of neighbors(cur)) {
      const id = p.x + ',' + p.z;
      if (
        seen.has(id) ||
        !land(p) ||
        blocked.some((b) => same(b, p)) ||
        pieces.some((b) => !edge(b.kind) && same(b, p))
      )
        continue;
      if (
        walls.has(
          key({ kind: 'wall', x: Math.max(p.x, cur.x), z: Math.max(p.z, cur.z), side: p.x !== cur.x }),
        )
      )
        continue;
      seen.add(id);
      queue.push([...trail, p]);
    }
  }
  return null;
}
