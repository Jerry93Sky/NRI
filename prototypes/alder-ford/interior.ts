import { cell, solid, sides, same, type Kind, type Point, type Piece } from './world';

export const entry = { x: 0, z: 2 };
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
export const floorCell = (p: Point) => Math.abs(p.x) <= 4 && p.z >= -4 && p.z <= 2;
export const insideName = (p: Piece) => (p.kind === 'chapel' ? 'Часовня · зал колоколов' : 'Дом у брода');
export function furnish(p: Piece) {
  if (p.fittings) return p.fittings;
  const pieces: Piece[] = [];
  const put = (kind: Kind, x: number, z: number, scale = 1, flip = false) =>
    pieces.push({ x, z, kind, side: false, scale, flip });
  if (p.kind === 'chapel') {
    put('round', 0, -3, 1.25);
    for (const s of [-1, 1]) {
      put('candles', s, -3);
      put('books', s * 3, -4);
      for (const z of [-1, 1]) put('bench', 2 * s, z, 1.25, true);
      put('chandelier', 3 * s, -2);
    }
    for (let z = -2; z < 2; z++) put('rug', 0, z);
  } else {
    put('hearth', -1, -4, 1.25);
    put('books', -3, -4);
    put('closet', 3, -4);
    put('bed', 3, -2, 1.25);
    put('nightstand', 2, -3);
    put('chest', 3, 1);
    put('table', -2, -1, 1.25);
    put('chair', -2, -2);
    put('chair', -2, 0, 1, true);
    put('rug', 0, -1, 1.5);
    put('candles', 1, 1);
    put('barrel', -4, 2);
    put('crates', -3, 2);
  }
  return pieces;
}
export function checkFittings(items: Piece[]) {
  const blocked = new Set<number>(),
    taken = new Set<number>();
  for (const p of items) {
    if (!furniture.includes(p.kind) || !floorCell(p) || same(p, entry) || taken.has(cell(p)))
      throw Error('Выбери место внутри зала, оставь вход свободным');
    if (solid(p)) blocked.add(cell(p));
    taken.add(cell(p));
  }
  const seen = new Set([cell(entry)]),
    queue = [entry];
  for (const p of queue)
    for (const n of sides({ ...p, kind: 'chair', side: false })) {
      if (!floorCell(n) || seen.has(cell(n)) || blocked.has(cell(n))) continue;
      queue.push(n);
      seen.add(cell(n));
    }
  if (seen.size + blocked.size !== 63) throw Error('Мебель перекрывает проход');
  for (const item of items) {
    if (solid(item) && !sides(item).some((n) => seen.has(cell(n))))
      throw Error('Оставь свободный подход к предмету');
  }
  return items;
}
export function interiorMap(parent: Piece, items: Piece[]) {
  const chapel = parent.kind === 'chapel';
  const pieces: Piece[] = [];
  for (let x = -4; x <= 4; x++) {
    for (let z = -4; z <= 2; z++) pieces.push({ x, z, kind: chapel ? 'paving' : 'wood', side: false });
    for (const z of [-4, 3])
      pieces.push({
        x,
        z,
        side: false,
        stone: chapel,
        kind: z === 3 && !x ? 'door' : Math.abs(x) === (chapel ? 2 : 3) ? 'window' : 'wall',
      });
  }
  for (let z = -4; z <= 2; z++)
    for (const x of [-4, 5])
      pieces.push({ x, z, side: true, stone: chapel, kind: z === -2 || z === 1 ? 'window' : 'wall' });
  return [...pieces, ...items];
}
