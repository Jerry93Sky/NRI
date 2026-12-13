import {
  foundation,
  footprint,
  cell,
  edge,
  groundMap,
  key,
  outside,
  role,
  terrain,
  type Kind,
  type Piece,
} from './world';
export const labels: Record<Kind | 'erase', string> = {
  chair: 'Стул',
  bench: 'Скамья',
  round: 'Круглый стол',
  bar: 'Стойка',
  bed: 'Кровать',
  books: 'Книжный шкаф',
  closet: 'Гардероб',
  nightstand: 'Тумба',
  hearth: 'Камин',
  chandelier: 'Люстра',
  candles: 'Свечи',
  rug: 'Ковёр',
  stairs: 'Лестница',
  hatch: 'Люк',
  casks: 'Бочки',
  crates: 'Ящики',
  cliff: 'Утёс',
  cave: 'Пещера',
  willow: 'Ива',
  apple: 'Яблоня',
  fountain: 'Фонтан',
  cart: 'Повозка',
  sign: 'Указатель',
  hay: 'Стог сена',
  tent: 'Шатёр',
  fire: 'Костёр',
  shrine: 'Святилище',
  mill: 'Мельница',
  horse: 'Лошадь',
  sheep: 'Овца',
  wolf: 'Волк',
  boat: 'Лодка',
  grass: 'Трава',
  road: 'Дорога',
  water: 'Река',
  bridge: 'Мост',
  paving: 'Брусчатка',
  wood: 'Пол',
  oak: 'Дуб',
  pine: 'Ель',
  rock: 'Камни',
  flowers: 'Цветы',
  reeds: 'Кувшинки',
  chapel: 'Звонница',
  house: 'Дом',
  stall: 'Лавка',
  well: 'Колодец',
  wall: 'Стена',
  door: 'Дверь',
  window: 'Окно',
  table: 'Стол',
  lamp: 'Фонарь',
  chest: 'Сундук',
  barrel: 'Бочка',
  mira: 'Мира',
  yan: 'Ян',
  ruta: 'Рута',
  erase: 'Ластик',
};
export const groups: Record<string, Kind[]> = {
  Земля: ['grass', 'road', 'water', 'bridge', 'paving', 'wood'],
  Природа: ['oak', 'pine', 'rock', 'flowers', 'reeds'],
  Деревня: ['house', 'chapel', 'stall', 'well'],
  Стены: ['wall', 'door', 'window', 'stairs', 'hatch'],
  Предметы: ['table', 'barrel', 'chest', 'lamp'],
  Мебель: ['chair', 'bench', 'round', 'bar', 'bed', 'books', 'closet', 'nightstand', 'rug'],
  Очаг: ['hearth', 'chandelier', 'candles', 'casks', 'crates', 'fire'],
  Окрестности: [
    'cliff',
    'cave',
    'willow',
    'apple',
    'tent',
    'shrine',
    'mill',
    'fountain',
    'cart',
    'sign',
    'hay',
  ],
  Жизнь: ['horse', 'sheep', 'wolf', 'boat'],
  Люди: ['mira', 'yan', 'ruta'],
};
export function fits(p: Piece) {
  return !outside(p) || (edge(p.kind) && !outside({ x: p.x - Number(p.side), z: p.z - Number(!p.side) }));
}
import { validatePlan } from './interior';
export function parse(text: string, nested = false): Piece[] {
  const data = JSON.parse(text);
  if (!Array.isArray(data) || data.length > 3660) throw Error();
  const keys = new Set<string>();
  const result: Piece[] = data.map((p) => {
    if (
      !p ||
      typeof p.kind !== 'string' ||
      !Object.hasOwn(labels, p.kind) ||
      p.kind === 'erase' ||
      !Number.isInteger(p.x) ||
      !Number.isInteger(p.z) ||
      typeof p.side !== 'boolean' ||
      (!edge(p.kind) && p.side) ||
      !fits(p) ||
      keys.has(key(p))
    )
      throw Error();
    keys.add(key(p));
    for (const field of ['pitch', 'canopy', 'garden'] as const) {
      if (p[field] !== undefined && (nested || p.kind !== 'house' || ![0, 1, 2].includes(p[field])))
        throw Error();
    }
    if (
      p.fittings !== undefined &&
      (nested ||
        !['house', 'chapel'].includes(p.kind) ||
        !Array.isArray(p.fittings) ||
        p.fittings.length > 800)
    )
      throw Error();

    if (
      p.upper !== undefined &&
      (!p.fittings ||
        !Array.isArray(p.upper) ||
        p.upper.length > 2 ||
        p.upper.some((a: unknown) => !Array.isArray(a) || a.length > 800))
    )
      throw Error();
    if (
      p.bays !== undefined &&
      (nested ||
        !['house', 'chapel'].includes(p.kind) ||
        !Array.isArray(p.bays) ||
        p.bays.length !== 2 ||
        p.bays.some((v: number) => !Number.isInteger(v) || v < 0 || v > 3))
    )
      throw Error();
    if (p.scale !== undefined && ![0.75, 1, 1.25, 1.5].includes(p.scale)) throw Error();
    if (p.roof !== undefined && (p.kind !== 'wood' || ![1, 2].includes(p.roof))) throw Error();
    if (p.stone !== undefined && typeof p.stone !== 'boolean') throw Error();
    if ([p.dx, p.dz].some((v) => v !== undefined && (!Number.isFinite(v) || Math.abs(v) > 0.49)))
      throw Error();
    if (p.flip !== undefined && typeof p.flip !== 'boolean') throw Error();
    return {
      x: p.x,
      z: p.z,
      kind: p.kind,
      side: p.side,
      ...(p.fittings
        ? {
            fittings: parse(JSON.stringify(p.fittings), true),
            upper: (p.upper ?? []).map((a: unknown) => parse(JSON.stringify(a), true)),
          }
        : {}),
      ...(p.pitch !== undefined ? { pitch: p.pitch } : {}),
      ...(p.canopy !== undefined ? { canopy: p.canopy } : {}),
      ...(p.garden !== undefined ? { garden: p.garden } : {}),
      ...(p.bays ? { bays: p.bays } : {}),
      ...(p.roof ? { roof: p.roof } : {}),
      ...(p.stone ? { stone: true } : {}),
      ...(p.dx !== undefined ? { dx: p.dx } : {}),
      ...(p.dz !== undefined ? { dz: p.dz } : {}),
      ...(p.scale !== undefined ? { scale: p.scale } : {}),
      ...(p.flip !== undefined ? { flip: p.flip } : {}),
    };
  });
  const g = groundMap(result);
  for (const p of result) {
    // Older maps used a fixed 9 by 7 room even in miniature houses.
    if (
      p.fittings &&
      p.scale === 0.75 &&
      !p.bays &&
      p.kind === 'house' &&
      !p.upper?.length &&
      p.fittings.some((o) => Math.abs(o.x) > 3 || o.z < -3)
    )
      p.bays = [1, 1];
    if (p.fittings) validatePlan(p);
    if (role(p.kind) && result.filter((o) => o.kind === p.kind).length > 1) throw Error();
    if (
      !edge(p.kind) &&
      !terrain(p.kind) &&
      (g.get(cell(p)) === 'water') !== ['reeds', 'boat'].includes(p.kind)
    )
      throw Error();
  }
  return result;
}
function clearance(p: Piece) {
  const f = foundation(p);
  if (f) return Math.max(f.w, f.d) + 0.07;
  if (p.kind === 'mill') return 1.15 * (p.scale ?? 1);
  if (['stall', 'tent', 'well', 'fountain', 'cart'].includes(p.kind)) return 0.66 * (p.scale ?? 1);
  return 0;
}
// A long narrow home can share a street with another. Reserve the eaves on all sides.
function conflicts(p: Piece, o: Piece, radius: number) {
  const a = foundation(p),
    b = foundation(o);
  if (a && b) {
    return Math.abs(a.x - b.x) < a.w + b.w + 0.42 && Math.abs(a.z - b.z) < a.d + b.d + 0.49;
  }
  const other = clearance(o);
  return (
    other > 0 &&
    Math.hypot(o.x + (o.dx ?? 0) - p.x - (p.dx ?? 0), o.z + (o.dz ?? 0) - p.z - (p.dz ?? 0)) < radius + other
  );
}
export function apply(map: Piece[], p: Piece, erase: boolean) {
  if (!fits(p)) throw Error('Край карты');
  const prev = map.find((o) => key(o) === key(p));
  const next = map.filter((o) => o !== prev);
  if (erase) {
    if (!prev) return map;
    if (prev.kind === 'window' || prev.kind === 'door') next.push({ ...prev, kind: 'wall' });
    return next;
  }
  if (prev?.kind === p.kind) return map;
  if ((p.kind === 'door' || p.kind === 'window') && !prev) throw Error('Щёлкни по готовой стене');
  if (
    (role(p.kind) || ['wood', 'water', 'bridge'].includes(p.kind)) &&
    map.some((o) => foundation(o) && footprint(o).some((q) => cell(q) === cell(p)))
  )
    throw Error('Это место занимает фундамент');
  if (terrain(p.kind)) {
    const prop = map.find((o) => !terrain(o.kind) && !edge(o.kind) && cell(o) === cell(p));
    if (prop && (p.kind === 'water') !== ['reeds', 'boat'].includes(prop.kind))
      throw Error('Сначала убери объект с клетки');
    if (p.kind === 'grass') return prev ? next : map;
  } else if (!edge(p.kind)) {
    if (prev) throw Error('Клетка занята · используй ластик');
    const radius = clearance(p);
    if (foundation(p)) {
      const pad = foundation(p)!;
      if (Math.abs(pad.x) + pad.w > 15 || Math.abs(pad.z) + pad.d > 15)
        throw Error('Весь фундамент должен быть на карте');
      const base = groundMap(map);
      const occupied = new Set(footprint(p).map(cell));
      if (
        [...occupied].some((id) => ['water', 'bridge', 'wood'].includes(base.get(id) ?? '')) ||
        map.some((o) => role(o.kind) && occupied.has(cell(o)))
      )
        throw Error('Для основания нужно свободное место на суше');
    }
    if (radius && map.some((o) => conflicts(p, o, radius)))
      throw Error('Слишком близко к соседнему объекту · отступи немного');
    if ((groundMap(map).get(cell(p)) === 'water') !== ['reeds', 'boat'].includes(p.kind))
      throw Error(['reeds', 'boat'].includes(p.kind) ? 'Поставь на воду' : 'Нужна суша или мост');
  }
  return [...next.filter((o) => !role(p.kind) || o.kind !== p.kind), p];
}
