import { cell, edge, groundMap, key, outside, role, terrain, type Kind, type Piece } from './world';
export const labels: Record<Kind | 'erase', string> = {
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
  Стены: ['wall', 'door', 'window'],
  Предметы: ['table', 'barrel', 'chest', 'lamp'],
  Люди: ['mira', 'yan', 'ruta'],
};
export function fits(p: Piece) {
  return !outside(p) || (edge(p.kind) && !outside({ x: p.x - Number(p.side), z: p.z - Number(!p.side) }));
}
export function parse(text: string): Piece[] {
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
    return { x: p.x, z: p.z, kind: p.kind, side: p.side };
  });
  const g = groundMap(result);
  for (const p of result) {
    if (role(p.kind) && result.filter((o) => o.kind === p.kind).length > 1) throw Error();
    if (!edge(p.kind) && !terrain(p.kind) && (g.get(cell(p)) === 'water') !== (p.kind === 'reeds'))
      throw Error();
  }
  return result;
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
  if (terrain(p.kind)) {
    const prop = map.find((o) => !terrain(o.kind) && !edge(o.kind) && cell(o) === cell(p));
    if (prop && (p.kind === 'water') !== (prop.kind === 'reeds'))
      throw Error('Сначала убери объект с клетки');
    if (p.kind === 'grass') return prev ? next : map;
  } else if (!edge(p.kind)) {
    if (prev) throw Error('Клетка занята · используй ластик');
    if ((groundMap(map).get(cell(p)) === 'water') !== (p.kind === 'reeds'))
      throw Error(p.kind === 'reeds' ? 'Поставь на воду' : 'Нужна суша или мост');
  }
  return [...next.filter((o) => !role(p.kind) || o.kind !== p.kind), p];
}
