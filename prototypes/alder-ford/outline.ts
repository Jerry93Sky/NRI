import { cell, edge, footprint, outside, sides, terrain, type Piece, type Point } from './world';
import { extend } from './construction';

// Rasterise the authored outline at cell centres to keep movement, roofs and edits on one grid.
export function fillOutline(points: Point[]) {
  const tiles: Piece[] = [];
  if (points.length < 3) return tiles;
  for (let z = -15; z < 15; z++) {
    const hits: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length];
      if (a.z > z + 0.5 !== b.z > z + 0.5) hits.push(a.x + ((b.x - a.x) * (z + 0.5 - a.z)) / (b.z - a.z));
    }
    hits.sort((a, b) => a - b);
    for (let j = 0; j < hits.length; j += 2)
      for (let x = Math.ceil(hits[j] - 0.5); x < hits[j + 1] - 0.5; x++)
        tiles.push({ x, z, side: false, kind: 'wood' });
  }
  return tiles;
}
function turn(a: Point, b: Point, c: Point) {
  return Math.sign((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
}
export function outline(map: Piece[], points: Point[], stone: boolean) {
  if (
    points.length < 3 ||
    points.length > 64 ||
    points.some((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) > 15)
  )
    throw Error('Нужно от 3 до 64 углов в пределах карты');
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i],
      b = points[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (!i && j === n - 1) continue;
      const c = points[j],
        d = points[(j + 1) % n];
      if (
        (['x', 'z'] as const).some(
          (k) => Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.max(c[k], d[k]) < Math.min(a[k], b[k]),
        )
      )
        continue;
      if (turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0)
        throw Error('Контур пересекает себя. Убери последний угол.');
    }
  }
  const floor = fillOutline(points),
    ids = new Set(floor.map(cell));
  if (floor.length < 4) throw Error('Нужно хотя бы четыре клетки пола');
  const reach = new Set([cell(floor[0])]);
  for (const id of reach) for (const d of [1, -1, 32, -32]) if (ids.has(id + d)) reach.add(id + d);
  if (reach.size !== ids.size) throw Error('Расширь узкий переход между частями здания');
  const occupied = new Set<number>();
  for (const p of map) {
    if (edge(p.kind)) {
      if (sides(p).some((q) => ids.has(cell(q)))) throw Error('Здесь уже стоит стена');
    } else if (!terrain(p.kind) || ['bridge', 'water', 'wood'].includes(p.kind)) {
      for (const q of footprint(p)) occupied.add(cell(q));
    }
  }
  if (floor.some((p) => occupied.has(cell(p)))) throw Error('Для контура нужен свободный участок суши');
  const base = map.filter((p) => !ids.has(cell(p)));
  const pieces = extend(base, [...base, ...floor], stone);
  const added = pieces.slice(base.length + floor.length);
  const front = added
    .filter((p) => sides(p).some((q) => !ids.has(cell(q)) && !outside(q) && !occupied.has(cell(q))))
    .sort((a, b) => Number(a.side) - Number(b.side) || b.z - a.z);
  if (!front.length) throw Error('Нет места для входа с улицы');
  const facade = front.filter((p) => p.z === front[0].z && p.side === front[0].side);
  const door = facade[Math.floor(facade.length / 2)];
  door.kind = 'door';
  for (const p of front)
    if (p !== door && (p.side ? p.z : p.x) % 3 === 0 && Math.abs(p.x - door.x) + Math.abs(p.z - door.z) > 1)
      p.kind = 'window';
  return pieces;
}
