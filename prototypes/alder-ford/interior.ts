import { metre } from './units';
import { cell, edge, key, foundation, solid, sides, same, type Kind, type Point, type Piece } from './world';

export const furniture: Kind[] = [
  'table',
  'chair',
  'bench',
  'round',
  'bar',
  'bed',
  'books',
  'closet',
  'nightstand',
  'chest',
  'barrel',
  'hearth',
  'candles',
  'chandelier',
  'rug',
  'crates',
  'casks',
];
export const lighting: Kind[] = ['hearth', 'candles', 'chandelier'];
// Exterior map is a compressed village view. One interior bay spans 0.28 outdoor units.
export function bounds(host: Piece) {
  const f = foundation(host)!;
  const rx = Math.round(f.w / metre - 0.5),
    depth = Math.round((2 * f.d) / metre);
  const top = -Math.floor(depth / 2),
    bottom = top + depth - 1;
  return { rx, top, bottom, width: rx * 2 + 1, depth };
}
export function floorCell(p: Point, h: Piece) {
  const { rx, top, bottom } = bounds(h);
  return Math.abs(p.x) <= rx && p.z >= top && p.z <= bottom;
}
export const partition = (p: Piece, h: Piece) => edge(p.kind) && sides(p).every((q) => floorCell(q, h));
export const entry = (h: Piece) => ({ x: 0, z: bounds(h).bottom });
export const address = (h: Piece, i: number) => key(h) + (i ? '@' + i : '');
export const insideName = (p: Piece) => (p.kind === 'chapel' ? 'Часовня · зал колоколов' : 'Дом у брода');
export function furnish(p: Piece) {
  if (p.fittings) return p.fittings;
  const { rx, top, bottom } = bounds(p);
  const pieces: Piece[] = [];
  const put = (kind: Kind, x: number, z: number, scale = 1, flip = false) =>
    pieces.push({ x, z, kind, side: false, scale, flip });
  if (p.kind === 'chapel') {
    put('round', 0, top + 1, 1);
    for (const s of [-1, 1]) {
      put('candles', s, top + 1);
      put('books', (rx === 3 ? rx : rx - 1) * s, top);
      for (let z = top + 3; z < bottom; z += 2) put('bench', 2 * s, z, 1, true);
      put('chandelier', (rx - 1) * s, top + 2);
    }
    for (let z = top + 2; z < bottom; z++) put('rug', 0, z);
  } else {
    put('hearth', -1, top);
    put('books', top === -3 && rx === 4 ? -rx : 1 - rx, top);
    put('closet', rx - 1, top);
    put('bed', rx - 1, top + 2, 1.25);
    put('nightstand', rx - 2, top + 1);
    put('chest', rx - 1, bottom - 1);
    put('table', -2, -1);
    put('chair', -2, -2);
    put('chair', -2, 0, 1, true);
    put('rug', 0, 0, 1.5);
    put('candles', 1, 1);
    put('barrel', -rx, bottom);
    put('crates', 1 - rx, bottom);
  }
  return pieces;
}
export const plans = (h: Piece) => [furnish(h), ...(h.upper ?? [])];
export function landing(h: Piece, items: Piece[], i: number): Point {
  const step = items.find((p) => p.kind === 'hatch');
  return i && step ? { x: step.x, z: step.z } : entry(h);
}
export function checkFittings(items: Piece[], h: Piece, i: number, strict = true) {
  const blocked = new Set<number>(),
    taken = new Set<string>(),
    walls = new Set<string>();
  const origin = landing(h, items, i);
  for (const p of items) {
    if (taken.has(key(p))) throw Error('Клетка занята');
    taken.add(key(p));
    if (partition(p, h)) {
      if (p.kind !== 'door' && strict) walls.add(key(p));
      continue;
    }
    if (![...furniture, 'stairs', 'hatch'].includes(p.kind) || !floorCell(p, h) || (!i && same(p, origin)))
      throw Error('Оставь свободным вход и сохрани контур здания');
    if (solid(p)) blocked.add(cell(p));
  }
  const seen = new Set([cell(origin)]),
    queue = [origin];
  const pass = (a: Point, b: Point) =>
    !walls.has(key({ kind: 'wall', x: Math.max(a.x, b.x), z: Math.max(a.z, b.z), side: a.x !== b.x }));
  for (const p of queue)
    for (const n of sides({ ...p, kind: 'chair', side: false })) {
      if (!floorCell(n, h) || seen.has(cell(n)) || blocked.has(cell(n)) || !pass(p, n)) continue;
      queue.push(n);
      seen.add(cell(n));
    }
  const { width, depth } = bounds(h);
  if (seen.size < 2 || seen.size + blocked.size !== width * depth)
    throw Error('Есть отрезанная комната. Добавь дверь или освободи проход');
  for (const p of items)
    if (!edge(p.kind) && solid(p) && !sides(p).some((n) => seen.has(cell(n)) && pass(p, n)))
      throw Error('Оставь подход к предмету');
  return items;
}
export function validatePlan(h: Piece) {
  const floors = plans(h);
  floors.forEach((items, i) => {
    checkFittings(items, h, i);
    const borders = new Set(items.filter((o) => edge(o.kind)).map(key));
    for (const a of [landing(h, items, i), ...items.filter((o) => o.kind === 'stairs')]) {
      const roomForTwo = sides({ ...a, kind: 'chair', side: false }).some(
        (b) =>
          floorCell(b, h) &&
          !items.some((o) => solid(o) && same(o, b)) &&
          !borders.has(
            key({ kind: 'wall', x: Math.max(a.x, b.x), z: Math.max(a.z, b.z), side: a.x !== b.x }),
          ),
      );
      if (!roomForTwo) throw Error('Оставь две соседние клетки для группы у входа и лестницы');
    }
    const up = items.filter((o) => o.kind === 'stairs'),
      down = items.filter((o) => o.kind === 'hatch');
    if (
      up.length !== Number(i < floors.length - 1) ||
      down.length !== Number(i > 0) ||
      (i && !floors[i - 1].some((o) => o.kind === 'stairs' && same(o, down[0])))
    )
      throw Error('Нужны парные лестницы');
  });
}
export function interiorMap(parent: Piece, items: Piece[], i: number) {
  const chapel = parent.kind === 'chapel',
    { rx, top, bottom } = bounds(parent);
  const pieces: Piece[] = [];
  for (let x = -rx; x <= rx; x++) {
    for (let z = top; z <= bottom; z++) pieces.push({ x, z, kind: chapel ? 'paving' : 'wood', side: false });
    for (const z of [top, bottom + 1])
      pieces.push({
        x,
        z,
        side: false,
        stone: chapel,
        kind:
          !i && z === bottom + 1 && !x
            ? 'door'
            : Math.abs(x) === (chapel ? 2 : z === top && !i ? rx - 2 : rx - 1)
              ? 'window'
              : 'wall',
      });
  }
  for (let z = top; z <= bottom; z++)
    for (const x of [-rx, rx + 1])
      pieces.push({
        x,
        z,
        side: true,
        stone: chapel,
        kind: z === top + 2 || z === bottom - 1 ? 'window' : 'wall',
      });
  return [...pieces, ...items];
}

export function lodge(h: Piece) {
  h.bays = [1, 0];
  const pieces = furnish(h);
  const item = (kind: Kind, x: number, z: number, scale = 1, flip = false): Piece => ({
    kind,
    x,
    z,
    side: false,
    scale,
    flip,
  });
  const partitionAt = (x: number, door: number): Piece[] =>
    Array.from({ length: 8 }, (_, n) => ({
      x,
      z: n - 4,
      kind: n - 4 === door ? 'door' : 'wall',
      side: true,
    }));
  h.fittings = [
    ...pieces,
    ...partitionAt(2, 0),
    item('stairs', -4, -1),
    item('chandelier', -2, 1),
    item('bench', -2, 2, 1, true),
    item('rug', 3, 0, 1.5),
  ];
  h.upper = [
    [
      item('hatch', -4, -1),
      ...partitionAt(-2, 1),
      ...partitionAt(3, 0),
      item('bed', -4, -3, 1.25),
      item('bed', 4, -3, 1.25),
      item('books', -1, -4),
      item('books', 1, -4),
      item('closet', -4, 2),
      item('chest', 4, 2),
      item('rug', 0, 1),
      item('rug', 0, 0),
      item('round', 0, -2),
      item('chair', -1, -2),
      item('chair', 1, -2),
      item('candles', -3, -2),
      item('candles', 3, -2),
      item('chandelier', 0, -1),
    ],
  ];
  validatePlan(h);
}
