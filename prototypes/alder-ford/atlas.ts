import { lodge } from './interior';
import { deckHeight, waterHeight } from './spans';
import {
  cell,
  edge,
  groundMap,
  foundation,
  footprint,
  key,
  role,
  terrain,
  village,
  type Piece,
  type Point,
  type Kind,
} from './world';
import { parse, apply } from './editor';
export type Atlas = { layers: Piece[][]; heights: number[] };
export const floorNames = ['Подвал', 'Общий зал', 'Второй этаж'];
export const flat = (): Atlas => ({ layers: [[], [], []], heights: Array(900).fill(0) });
export const delta = (k: string) => (k === 'stairs' ? 1 : k === 'hatch' ? -1 : 0);
export const index = (x: number, z: number) => x + 15 + (z + 15) * 30;
export function demo(legacy = false) {
  const world = flat(),
    base = village();
  lodge(base.find((p) => p.kind === 'house' && p.x === 12 && p.z === -4)!);
  const occupied = new Set<number>();
  for (const house of base.filter((o) => foundation(o))) {
    if (house.kind === 'house' && house.z === 10) house.flip = true;
    for (const q of footprint(house)) occupied.add(cell(q));
    // Keep the walk up to the front steps visible under the tree crowns.
    for (let dz = 2; dz <= 4; dz++)
      for (let dx = -1; dx <= 1; dx++)
        occupied.add(cell({ x: house.x + dx, z: house.z + (house.flip ? -dz : dz) }));
  }
  for (let n = base.length - 1; n >= 0; n--)
    if (occupied.has(cell(base[n])) && ['oak', 'pine', 'rock', 'flowers'].includes(base[n].kind))
      base.splice(n, 1);
  if (!legacy)
    for (const p of base) {
      if ((p.x === -4 && p.z === 7 && p.kind === 'oak') || (p.x === -2 && p.z === 8 && p.kind === 'pine'))
        p.kind = 'flowers';
      if (p.z >= 6 && p.x >= -8 && p.x <= 0 && ['pine', 'oak'].includes(p.kind)) p.scale = 0.75;
    }
  world.layers[1] = base;
  const add = (l: number, x: number, z: number, kind: Kind) => {
    const p = { x, z, kind, side: false };
    world.layers[l] = world.layers[l].filter((o) => key(o) !== key(p)).concat(p);
  };
  for (const i of [0, 2])
    world.layers[i] = base
      .filter((p) => p.kind === 'wood' || edge(p.kind))
      .map((p) => (edge(p.kind) && (i === 0 || p.kind === 'door') ? { ...p, kind: 'wall' } : p));
  const sets: [number, number, Kind][][] = [
    [
      [-4, -2, 'stairs'],
      [-8, -5, 'casks'],
      [-6, -5, 'casks'],
      [-3, -5, 'crates'],
      [-8, -3, 'barrel'],
      [-7, -2, 'table'],
      [-5, -4, 'candles'],
      [-3, -3, 'chest'],
    ],
    [
      [-8, -4, 'stairs'],
      [-4, -2, 'hatch'],
      [-5, -6, 'bar'],
      [-3, -4, 'hearth'],
      [-7, -1, 'bench'],
      [-4, -4, 'chair'],
      [-5, -3, 'rug'],
      [-4, 4, 'cart'],
      [legacy ? -2 : -9, legacy ? 5 : 4, 'fire'],
      [-10, 4, 'sign'],
      [0, -4, 'willow'],
      [-8, 6, 'apple'],
      [6, -6, 'cliff'],
      [11, -6, 'cave'],
      [12, 7, 'mill'],
      [-5, 6, 'horse'],
      [3, 6, 'boat'],
    ],
    [
      [-8, -4, 'hatch'],
      [-6, -5, 'bed'],
      [-5, -5, 'nightstand'],
      [-3, -5, 'bed'],
      [-8, -2, 'books'],
      [-4, -3, 'rug'],
      [-6, -2, 'round'],
      [-5, -2, 'chair'],
      [-3, -2, 'closet'],
      [-7, -5, 'candles'],
    ],
  ];
  sets.forEach((items, i) => items.forEach(([x, z, k]) => add(i, x, z, k)));
  for (let z = -15; z < 15; z++)
    for (let x = -15; x < 15; x++) {
      world.heights[index(x, z)] =
        Math.round(
          100 *
            (3.3 * Math.exp(-((x - 10) ** 2 + (z + 9) ** 2) / 16) +
              2.5 * Math.exp(-((x + 7) ** 2 + (z - 10) ** 2) / 17) +
              1.55 * Math.exp(-((x + 2) ** 2 + (z + 11) ** 2) / 14)),
        ) / 100;
    }
  return world;
}
export function readAtlas(text: string): Atlas {
  const raw = JSON.parse(text);
  if (Array.isArray(raw)) return { ...flat(), layers: [[], parse(text), []] };
  if (
    !raw ||
    !Array.isArray(raw.layers) ||
    raw.layers.length !== 3 ||
    !Array.isArray(raw.heights) ||
    raw.heights.length !== 900 ||
    !raw.heights.every((n: number) => Number.isFinite(n) && n >= -2 && n <= 4)
  )
    throw Error();
  const layers: Piece[][] = raw.layers.map((a: unknown) => parse(JSON.stringify(a)));
  layers.forEach((layer, i) => {
    const g = groundMap(layer);
    for (const p of layer) {
      if (
        i !== 1 &&
        (role(p.kind) ||
          (terrain(p.kind) && !['wood', 'paving'].includes(p.kind)) ||
          (!edge(p.kind) && !g.has(cell(p))))
      )
        throw Error();
      const step = delta(p.kind);
      if (step && !layers[i + step]?.some((o) => key(o) === key(p) && delta(o.kind) === -step)) throw Error();
    }
  });
  return { layers, heights: raw.heights };
}
export function revise(world: Atlas, level: number, next: Piece[]): Atlas {
  const layers = world.layers.slice();
  if (level !== 1) {
    const g = groundMap(next);
    if (
      next.some(
        (p) =>
          role(p.kind) ||
          (terrain(p.kind) && !['wood', 'paving'].includes(p.kind)) ||
          (!edge(p.kind) && !g.has(cell(p))),
      )
    )
      throw Error('На этом этаже нужен пол. Герои стартуют внизу, на первом этаже.');
  }
  const old = layers[level];
  layers[level] = next;
  for (const p of old) {
    const d = delta(p.kind);
    if (d && !next.includes(p)) layers[level + d] = layers[level + d].filter((o) => key(o) !== key(p));
  }
  for (const p of next) {
    const d = delta(p.kind);
    if (!d || old.includes(p)) continue;
    const target = layers[level + d];
    if (!target) throw Error('За границей здания. Выбери другое направление.');
    const dest: Piece = { ...p, kind: d > 0 ? 'hatch' : 'stairs' };
    if (target.some((o) => key(o) === key(dest)) || groundMap(target).get(cell(p)) === 'water')
      throw Error('Переход занят на соседнем этаже');
    const landing =
      level + d === 1 || groundMap(target).has(cell(p))
        ? target
        : apply(target, { ...dest, kind: 'wood' }, false);
    layers[level + d] = apply(landing, dest, false);
  }
  return { ...world, layers };
}
export function heightSampler(world: Atlas, level: number, riverbed = false) {
  if (level !== 1) return (_x: number, _z: number) => 0;
  const g = groundMap(world.layers[1]);
  const fixed = new Set<number>();
  for (const p of world.layers[1])
    if (edge(p.kind) || ['wood', 'water', 'bridge', 'paving'].includes(p.kind)) {
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) fixed.add(cell(p) + i + j * 32);
    }
  // Blend a level building pad into the sculpted surface without mutating saved heights.
  const pads = new Map<number, { y: number; strength: number }>();
  for (const piece of world.layers[1]) {
    const f = foundation(piece);
    if (!f) continue;
    const target = fixed.has(cell(piece)) ? 0 : world.heights[index(piece.x, piece.z)];
    for (let x = Math.max(-15, piece.x - 7); x <= Math.min(14, piece.x + 7); x++)
      for (let z = Math.max(-15, piece.z - 7); z <= Math.min(14, piece.z + 7); z++) {
        const id = cell({ x, z });
        const distance = Math.max(Math.abs(x + 0.5 - f.x) - f.w, Math.abs(z + 0.5 - f.z) - f.d);
        const shoulder = Math.min(4.5, 1.52 + Math.abs(target - world.heights[index(x, z)]) * 0.94);
        const s = Math.max(0, Math.min(1, 1 - (distance - 0.69) / shoulder));
        const strength = s * s * (3 - 2 * s);
        if (strength > (pads.get(id)?.strength ?? 0)) pads.set(id, { y: target, strength });
      }
  }
  const lattice = (x: number, z: number) => {
    x = Math.max(-15, Math.min(14, x));
    z = Math.max(-15, Math.min(14, z));
    const id = cell({ x, z });
    if (g.get(id) === 'water') return waterHeight;
    if (g.get(id) === 'bridge') return riverbed ? waterHeight : deckHeight;
    if (fixed.has(id)) return 0;
    const base = world.heights[index(x, z)],
      pad = pads.get(id);
    return pad ? base + (pad.y - base) * pad.strength : base;
  };
  // Geometry, grass and actors repeatedly read the same clamped 30x30 lattice.
  const values = Float64Array.from({ length: 900 }, (_, i) =>
    lattice((i % 30) - 15, Math.floor(i / 30) - 15),
  );
  const sample = (x: number, z: number) =>
    values[index(Math.max(-15, Math.min(14, x)), Math.max(-15, Math.min(14, z)))];
  const mix = (a: number, b: number, t: number) => a + (b - a) * t * t * (3 - 2 * t);
  return (x: number, z: number) => {
    const a = Math.floor(x - 0.5),
      b = Math.floor(z - 0.5),
      u = x - 0.5 - a,
      v = z - 0.5 - b;
    // Keep level pads and shore edges pinned. Avoid horizontal terraces at every sample on hills.
    const corners = [sample(a, b), sample(a + 1, b), sample(a, b + 1), sample(a + 1, b + 1)];
    if (corners.every((n) => n === corners[0])) return corners[0];
    if ([0, 1, 32, 33].some((d) => fixed.has(cell({ x: a, z: b }) + d)))
      return mix(mix(corners[0], corners[1], u), mix(corners[2], corners[3], u), v);
    const curve = (l: number, p: number, q: number, r: number, t: number) => {
      const slope = (a: number, b: number) => (a * b > 0 ? (2 * a * b) / (a + b) : 0);
      return mix(p, q, t) + t * (1 - t) * ((1 - t) * slope(p - l, q - p) - t * slope(q - p, r - q));
    };
    const row = (j: number) => curve(sample(a - 1, j), sample(a, j), sample(a + 1, j), sample(a + 2, j), u);
    return curve(row(b - 1), row(b), row(b + 1), row(b + 2), v);
  };
}
