export type Point = { x: number; z: number };
export const grounds = ['grass', 'road', 'water', 'bridge', 'paving', 'wood'] as const;
export type Ground = (typeof grounds)[number];
export const roles = ['mira', 'yan', 'ruta'] as const;
export const extras = [
  'chair',
  'bench',
  'round',
  'bar',
  'bed',
  'books',
  'closet',
  'nightstand',
  'hearth',
  'chandelier',
  'candles',
  'rug',
  'stairs',
  'hatch',
  'casks',
  'crates',
  'cliff',
  'cave',
  'willow',
  'apple',
  'fountain',
  'cart',
  'sign',
  'hay',
  'tent',
  'fire',
  'shrine',
  'mill',
  'horse',
  'sheep',
  'wolf',
  'boat',
] as const;
export type Kind =
  | (typeof extras)[number]
  | Ground
  | (typeof roles)[number]
  | 'oak'
  | 'pine'
  | 'rock'
  | 'flowers'
  | 'chapel'
  | 'house'
  | 'stall'
  | 'well'
  | 'reeds'
  | 'wall'
  | 'door'
  | 'window'
  | 'table'
  | 'barrel'
  | 'chest'
  | 'lamp';
export type Piece = Point & {
  fittings?: Piece[];
  upper?: Piece[][];
  pitch?: 0 | 1 | 2;
  canopy?: 0 | 1 | 2;
  garden?: 0 | 1 | 2;
  bays?: [number, number];
  stone?: boolean;
  roof?: 1 | 2;
  dx?: number;
  dz?: number;
  flip?: boolean;
  scale?: number;
  kind: Kind;
  side: boolean;
};
export const edge = (k: string) => ['wall', 'door', 'window'].includes(k);
export const terrain = (k: string): k is Ground => grounds.some((g) => g === k);
export const role = (k: string) => roles.some((r) => r === k);
export const outside = ({ x, z }: Point) => x < -15 || x >= 15 || z < -15 || z >= 15;
export const cell = ({ x, z }: Point) => x + z * 32;
export const groundMap = (pieces: Piece[]) =>
  new Map(pieces.filter((p) => terrain(p.kind)).map((p) => [cell(p), p.kind]));
export const solid = (p: Piece) =>
  !edge(p.kind) &&
  !terrain(p.kind) &&
  !role(p.kind) &&
  !['flowers', 'stairs', 'hatch', 'rug', 'chandelier'].includes(p.kind);
export const key = (p: Piece) =>
  p.x + ':' + p.z + ':' + (edge(p.kind) ? (p.side ? 'v' : 'h') : terrain(p.kind) ? 'g' : 'p');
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
import { metre } from './units';
export function foundation(p: Piece) {
  if (p.kind !== 'house' && p.kind !== 'chapel') return;
  const scale = p.scale ?? 1;
  return {
    x: p.x + 0.5 + (p.dx ?? 0),
    z: p.z + 0.5 + (p.dz ?? 0),
    w:
      (Math.round(((p.kind === 'chapel' ? 1.43 : 1.18) * scale) / metre - 0.5) + 0.5 + (p.bays?.[0] ?? 0)) *
      metre,
    d: (Math.round(((p.kind === 'chapel' ? 2.92 : 2.24) * scale) / metre) / 2 + (p.bays?.[1] ?? 0)) * metre,
  };
}
export function footprint(p: Piece): Point[] {
  const f = foundation(p);
  if (!f) return [p];
  const points: Point[] = [];
  for (let x = Math.ceil(f.x - 0.5 - f.w - 0.09); x <= f.x - 0.5 + f.w + 0.09; x++)
    for (let z = Math.ceil(f.z - 0.5 - f.d - 0.09); z <= f.z - 0.5 + f.d + 0.09; z++)
      if (!outside({ x, z })) points.push({ x, z });
  return points;
}
export function route(
  start: Point,
  goals: Point[],
  pieces: Piece[],
  open: Set<string>,
  blocked: Point[],
  canStep: (from: Point, to: Point) => boolean = () => true,
) {
  const occupied = new Set([...blocked, ...pieces.filter(solid).flatMap(footprint)].map(cell));
  const ground = groundMap(pieces);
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
        outside(p) ||
        !canStep(cur, p) ||
        ground.get(cell(p)) === 'water' ||
        occupied.has(cell(p))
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

export function village() {
  const out = inn();
  const put = (x: number, z: number, kind: Kind) => out.push({ x, z, kind, side: false });
  for (let z = -15; z < 15; z++)
    for (let x = -15; x < 15; x++) {
      const bank = z < -6 ? Math.floor((-z - 5) / 3) : z > 5 ? -Math.floor((z - 4) / 3) : 0;
      if (x >= 1 + bank && x < 5 + bank) put(x, z, z >= 1 && z <= 3 ? 'bridge' : 'water');
      else if (x >= -9 && x < -2 && z >= -6 && z < 0) put(x, z, 'wood');
      else if (x >= 5 && x < 12 && z >= -3 && z < 5) put(x, z, 'paving');
      else if (
        (z >= 1 && z <= 3) ||
        x === -11 ||
        x === -10 ||
        x === 7 ||
        x === 8 ||
        ((x === -5 || x === -6) && z >= 0)
      )
        put(x, z, 'road');
    }
  const spots: Partial<Record<Kind, number[][]>> = {
    mira: [[-3, 2]],
    yan: [[-2, 3]],
    ruta: [[-7, -5]],
    chapel: [[8, -3]],
    house: [
      [12, -4],
      [12, 7],
      [-12, 8],
      [-6, 10],
      [-12, -5],
      [-5, -10],
    ],
    stall: [
      [6, 0],
      [11, 0],
      [10, 5],
    ],
    well: [[8, 2]],
    lamp: [
      [0, 0],
      [0, 5],
      [5, 0],
      [6, 4],
      [-9, 0],
      [-2, 0],
      [7, -1],
      [9, -1],
    ],
    flowers: [
      [-8, 0],
      [-7, 0],
      [-3, 0],
      [-10, 0],
      [10, -3],
      [6, -3],
      [-1, -1],
      [-1, 5],
      [-5, 5],
      [6, 6],
    ],
    reeds: [
      [1, -2],
      [4, -4],
      [1, 5],
      [3, 7],
      [4, -1],
      [2, -7],
    ],
    rock: [
      [0, -3],
      [0, -4],
      [5, -5],
      [5, 5],
      [-1, 7],
      [0, 6],
      [0, -7],
      [-1, -6],
    ],
    oak: [
      [-1, -4],
      [-12, -1],
      [-8, 6],
      [6, -6],
      [13, 1],
      [12, 4],
      [-4, 7],
      [-11, 5],
      [5, 8],
      [0, -9],
      [-8, -8],
    ],
    pine: [
      [-13, 0],
      [-13, 5],
      [-3, -8],
      [13, -1],
      [6, -8],
      [-2, 8],
      [13, -8],
    ],
  };
  for (const [k, list] of Object.entries(spots)) for (const [x, z] of list) put(x, z, k as Kind);
  out
    .filter((p) => p.kind === 'house')
    .forEach((p, i) => {
      p.pitch = ([2, 0, 1] as const)[i % 3];
      p.canopy = ([1, 2, 0] as const)[i % 3];
      p.garden = i % 2 ? 1 : 2;
    });
  const used = new Set(out.map(cell));
  let seed = 33;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let z = -15; z < 15; z++)
    for (let x = -15; x < 15; x++) {
      if (used.has(cell({ x, z }))) continue;
      const outer = Math.abs(x) > 11 || Math.abs(z) > 8;
      if (outer && rand() < 0.31) put(x, z, rand() < 0.48 ? 'pine' : 'oak');
      else if ((outer || z > 4 || x < -10 || z < -6) && rand() < 0.16)
        put(x, z, rand() < 0.73 ? 'flowers' : 'rock');
    }
  return out;
}
