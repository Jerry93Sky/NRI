import { materialOptions } from './materials.mjs';

export const world = Object.freeze({ width: 24, depth: 16 });
export const groundMaterials = Object.freeze({ grid: 'Сетка', ...materialOptions('ground') });
export const floorMaterials = Object.freeze({
  timber: 'Дубовые доски', stone: 'Известняк', tiles: 'Терракотовая плитка', ...materialOptions('floor'),
});
export const roofMaterials = Object.freeze({ terracotta: 'Терракота', slate: 'Сланец', straw: 'Дранка', ...materialOptions('roof') });
export const roofKinds = Object.freeze({ gable: 'Двускатная', shed: 'Односкатная', flat: 'Плоская' });

const same = (a, b) => a.x === b.x && a.y === b.y;
const axis = (a, b) => a.y === b.y ? 'x' : 'y';
const rectPoints = ({ x, y, width, depth }) => [{ x, y }, { x: x + width, y }, { x: x + width, y: y + depth }, { x, y: y + depth }];
const edges = points => points.map((a, index) => [a, points[(index + 1) % points.length]]);
const validId = value => typeof value === 'string' && /^[a-z0-9-]{8,40}$/u.test(value);
const validText = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 60;
const count = (value, limit) => Array.isArray(value) && value.length <= limit;
const keyValid = (options, value) => typeof value === 'string' && Object.hasOwn(options, value);
const gridPoint = point => point && Number.isInteger(point.x) && Number.isInteger(point.y) && point.x >= 1 && point.y >= 1 && point.x < world.width && point.y < world.depth;
const between = (value, a, b) => value >= Math.min(a, b) && value <= Math.max(a, b);
const overlaps = (a, b, c, d) => Math.max(Math.min(a, b), Math.min(c, d)) <= Math.min(Math.max(a, b), Math.max(c, d));

const defaultId = () => globalThis.crypto.randomUUID();

function error(message) {
  throw new Error(message);
}

function wallIntersection([a, b], [c, d]) {
  const first = axis(a, b);
  const second = axis(c, d);
  if (first === 'x' && second === 'x') return a.y === c.y && overlaps(a.x, b.x, c.x, d.x);
  if (first === 'y' && second === 'y') return a.x === c.x && overlaps(a.y, b.y, c.y, d.y);
  if (first === 'x') return between(c.x, a.x, b.x) && between(a.y, c.y, d.y);
  return between(a.x, c.x, d.x) && between(c.y, a.y, b.y);
}

export function validContour(points) {
  if (!count(points, 16) || points.length < 4 || !points.every(gridPoint)) return false;
  const border = edges(points);
  for (const [index, [a, b]] of border.entries()) {
    const turn = border[(index + 1) % border.length][1];
    if (same(a, b) || (a.x !== b.x && a.y !== b.y) || axis(a, b) === axis(b, turn)) return false;
    for (let other = index + 2; other < border.length; other++) {
      if (index === 0 && other === border.length - 1) continue;
      if (wallIntersection(border[index], border[other])) return false;
    }
  }
  return true;
}

export function inside(point, polygon, includeEdge = true) {
  let contained = false;
  for (const [a, b] of edges(polygon)) {
    if (a.x === b.x && point.x === a.x && between(point.y, a.y, b.y)) return includeEdge;
    if (a.y === b.y && point.y === a.y && between(point.x, a.x, b.x)) return includeEdge;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < a.x) contained = !contained;
  }
  return contained;
}

function inBuilding(room, contour) {
  if (!rectPoints(room).every(point => gridPoint(point) && inside(point, contour, false))) return false;
  if (edges(rectPoints(room)).some(edge => edges(contour).some(other => wallIntersection(edge, other)))) return false;
  return true;
}

function roomsConflict(a, b) {
  return overlaps(a.x, a.x + a.width, b.x, b.x + b.width) && overlaps(a.y, a.y + a.depth, b.y, b.y + b.depth);
}

export function wallsFor(building, floor) {
  const wall = ([a, b], index, owner) => ({ id: `${owner}:${index}`, owner, a, b, length: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) });
  return [
    ...edges(building.contour).map((edge, index) => wall(edge, index, 'shell')),
    ...floor.rooms.flatMap(room => edges(rectPoints(room)).map((edge, index) => wall(edge, index, room.id))),
  ];
}

export const onWall = (wall, t) => ({ x: wall.a.x + (wall.b.x - wall.a.x) * t, y: wall.a.y + (wall.b.y - wall.a.y) * t });

export function nearestWall(point, walls, range = 0.6) {
  let best = null;
  for (const wall of walls) {
    const dimension = axis(wall.a, wall.b);
    const next = Math.max(0, Math.min(1, (point[dimension] - wall.a[dimension]) / (wall.b[dimension] - wall.a[dimension])));
    const wallPoint = onWall(wall, next);
    const distance = Math.hypot(wallPoint.x - point.x, wallPoint.y - point.y);
    if (distance <= range && (!best || distance < best.distance)) best = { wall, t: next, distance };
  }
  return best;
}

export function wallPieces(wall, floor) {
  let next = 0;
  const pieces = [];
  for (const item of floor.openings.filter(opening => opening.wallId === wall.id).sort((a, b) => a.from - b.from)) {
    if (item.from > next) pieces.push({ a: onWall(wall, next), b: onWall(wall, item.from) });
    pieces.push({ a: onWall(wall, item.from), b: onWall(wall, item.to), opening: item });
    next = item.to;
  }
  if (next < 1) pieces.push({ a: onWall(wall, next), b: wall.b });
  return pieces;
}

const makeFloor = (index, id) => ({ id: id(), name: `${index + 1} этаж`, material: 'timber', rooms: [], openings: [] });
const floorOf = (state, floorId) => state.floors.find(floor => floor.id === floorId) ?? error('Выберите этаж.');

export function createDocument(name = 'Новое здание', id = defaultId) {
  const state = { format: 1, id: id(), name, contour: [], floors: [], stairs: [], roof: null };
  assertDocument(state);
  return state;
}

export function assertDocument(state) {
  if (!state || state.format !== 1 || !validId(state.id) || !validText(state.name) || !count(state.contour, 16) || !count(state.floors, 4) || !count(state.stairs, 12)) error('Не удалось открыть документ здания.');
  if (state.ground !== undefined && !keyValid(groundMaterials, state.ground)) error('Поверхность карты недоступна.');
  if (state.contour.length ? !validContour(state.contour) || !state.floors.length : state.floors.length || state.stairs.length || state.roof !== null) error('Контур должен быть замкнут и не пересекать себя.');
  const ids = new Set([state.id]);
  function entity(value) {
    if (!value || !validId(value.id) || ids.has(value.id)) error('Не удалось восстановить связи здания.');
    ids.add(value.id);
  }
  for (const floor of state.floors) {
    entity(floor);
    if (!validText(floor.name) || !keyValid(floorMaterials, floor.material) || !count(floor.rooms, 32) || !count(floor.openings, 64)) error('Проверьте свойства этажа.');
    for (const [index, room] of floor.rooms.entries()) {
      entity(room);
      if (!validText(room.name) || !gridPoint(room) || !Number.isInteger(room.width) || !Number.isInteger(room.depth) || room.width < 2 || room.depth < 2 || room.width >= world.width || room.depth >= world.depth || !inBuilding(room, state.contour)) error('Поместите комнату внутри контура. Минимальный размер 2 × 2 клетки.');
      if (room.material !== undefined && !keyValid(floorMaterials, room.material)) error('Материал комнаты недоступен.');
      if (floor.rooms.slice(0, index).some(other => roomsConflict(room, other))) error('Оставьте зазор между комнатами.');
    }
    const walls = wallsFor(state, floor);
    for (const [index, opening] of floor.openings.entries()) {
      entity(opening);
      const owner = walls.find(wall => wall.id === opening.wallId);
      if (!owner || !['door', 'window'].includes(opening.kind) || !Number.isFinite(opening.from) || !Number.isFinite(opening.to) || opening.from <= 0 || opening.to >= 1 || opening.from >= opening.to) error('Оставьте место между проёмом и углом стены.');
      if (floor.openings.slice(0, index).some(other => other.wallId === opening.wallId && overlaps(other.from, other.to, opening.from, opening.to))) error('В этом участке уже есть проём.');
    }
  }
  for (const [index, stair] of state.stairs.entries()) {
    entity(stair);
    const from = state.floors.findIndex(floor => floor.id === stair.from);
    const to = state.floors.findIndex(floor => floor.id === stair.to);
    if (from < 0 || to < 0 || Math.abs(from - to) !== 1 || !gridPoint(stair) || !inside(stair, state.contour, false)) error('Поставьте лестницу внутри здания и свяжите соседние этажи.');
    if (state.stairs.slice(0, index).some(other => same(stair, other) && [other.from, other.to].some(id => id === stair.from || id === stair.to))) error('Лестница уже занимает эту клетку.');
  }
  if (state.roof !== null) {
    entity(state.roof);
    if (state.roof.buildingId !== state.id || !keyValid(roofKinds, state.roof.kind) || !keyValid(roofMaterials, state.roof.material)) error('Проверьте привязку и материал крыши.');
  }
  return state;
}

export function changeBuilding(state, action, id = defaultId) {
  const next = structuredClone(state);
  const floor = () => floorOf(next, action.floorId);
  switch (action.kind) {
    case 'contour':
      if (next.contour.length) error('Создайте новый черновик, чтобы начертить другой контур.');
      next.contour = action.points;
      next.floors.push(makeFloor(0, id));
      break;
    case 'floor-add':
      if (!next.contour.length || next.floors.length === 4) error('Сначала завершите контур. В образце доступно до четырёх этажей.');
      next.floors.push(makeFloor(next.floors.length, id));
      break;
    case 'floor-delete':
      if (next.floors.at(-1)?.id !== action.floorId || next.floors.length <= 1) error('В этом образце можно снять только верхний добавленный этаж.');
      next.floors.pop();
      next.stairs = next.stairs.filter(stair => stair.from !== action.floorId && stair.to !== action.floorId);
      break;
    case 'room': {
      const x = Math.min(action.a.x, action.b.x), y = Math.min(action.a.y, action.b.y);
      const current = floor();
      current.rooms.push({ id: id(), name: `Комната ${current.rooms.length + 1}`, x, y, width: Math.abs(action.a.x - action.b.x), depth: Math.abs(action.a.y - action.b.y) });
      break;
    }
    case 'opening': {
      const current = floor();
      const nearest = nearestWall(action.point, wallsFor(next, current));
      if (!nearest) error('Щёлкните по линии готовой стены.');
      const half = (action.opening === 'door' ? 0.9 : 1.3) / nearest.wall.length / 2;
      current.openings.push({ id: id(), kind: action.opening, wallId: nearest.wall.id, from: nearest.t - half, to: nearest.t + half });
      break;
    }
    case 'stairs':
      floor();
      next.stairs.push({ id: id(), x: action.point.x, y: action.point.y, from: action.floorId, to: action.to });
      break;
    case 'roof': {
      if (!next.floors.length) error('Сначала завершите контур здания.');
      next.roof = { id: next.roof?.id ?? id(), buildingId: next.id, kind: action.shape, material: next.roof?.material ?? 'terracotta' };
      break;
    }
    case 'material': {
      if (action.target === 'ground') next.ground = action.value;
      else if (action.target === 'floor') floor().material = action.value;
      else if (action.target === 'roof' && next.roof) next.roof.material = action.value;
      else if (action.target === 'room') {
        const room = floor().rooms.find(room => room.id === action.id);
        if (!room) error('Выберите комнату.');
        if (action.value === '') delete room.material;
        else room.material = action.value;
      } else error('Поверхность недоступна.');
      break;
    }
    case 'rename': {
      const subject = action.id === next.id ? next : action.id === action.floorId ? floor() : floor().rooms.find(room => room.id === action.id);
      if (!subject) error('Выберите комнату или этаж.');
      subject.name = action.name.trim();
      break;
    }
    case 'delete': {
      const current = floor();
      current.rooms = current.rooms.filter(room => room.id !== action.id);
      current.openings = current.openings.filter(opening => opening.id !== action.id && !opening.wallId.startsWith(`${action.id}:`));
      next.stairs = next.stairs.filter(stair => stair.id !== action.id);
      if (next.roof?.id === action.id) next.roof = null;
      break;
    }
    default:
      error('Операция недоступна.');
  }
  return assertDocument(next);
}

export function duplicateBuilding(source, id = defaultId) {
  const draft = structuredClone(source);
  draft.id = id();
  draft.name = `${source.name.slice(0, 51)} · копия`;
  const floors = new Map();
  for (const floor of draft.floors) {
    floors.set(floor.id, id());
    floor.id = floors.get(floor.id);
    const rooms = new Map();
    for (const room of floor.rooms) {
      rooms.set(room.id, id());
      room.id = rooms.get(room.id);
    }
    for (const opening of floor.openings) {
      const [owner, edge] = opening.wallId.split(':');
      opening.id = id();
      opening.wallId = `${rooms.get(owner) ?? owner}:${edge}`;
    }
  }
  for (const stair of draft.stairs) {
    stair.id = id();
    stair.from = floors.get(stair.from);
    stair.to = floors.get(stair.to);
  }
  if (draft.roof) draft.roof = { ...draft.roof, id: id(), buildingId: draft.id };
  return assertDocument(draft);
}

export function exampleTavern(id = defaultId) {
  let state = createDocument('Таверна «Северный фонарь»', id);
  const use = action => { state = changeBuilding(state, action, id); };
  use({ kind: 'contour', points: [{ x: 4, y: 3 }, { x: 20, y: 3 }, { x: 20, y: 13 }, { x: 4, y: 13 }] });
  const floorId = state.floors[0].id;
  use({ kind: 'room', floorId, a: { x: 6, y: 5 }, b: { x: 12, y: 11 } });
  use({ kind: 'room', floorId, a: { x: 14, y: 5 }, b: { x: 18, y: 8 } });
  use({ kind: 'rename', floorId, id: state.floors[0].rooms[0].id, name: 'Общий зал' });
  use({ kind: 'rename', floorId, id: state.floors[0].rooms[1].id, name: 'Кухня' });
  use({ kind: 'material', target: 'ground', value: 'meadow-grass@1' });
  use({ kind: 'material', target: 'floor', floorId, value: 'oak-planks@1' });
  use({ kind: 'material', target: 'room', floorId, id: state.floors[0].rooms[1].id, value: 'limestone-paving@1' });
  use({ kind: 'opening', floorId, point: { x: 9, y: 13 }, opening: 'door' });
  use({ kind: 'opening', floorId, point: { x: 11, y: 3 }, opening: 'window' });
  use({ kind: 'floor-add' });
  const upper = state.floors[1].id;
  use({ kind: 'material', target: 'floor', floorId: upper, value: 'oak-planks@1' });
  use({ kind: 'room', floorId: upper, a: { x: 6, y: 5 }, b: { x: 18, y: 9 } });
  use({ kind: 'rename', floorId: upper, id: state.floors[1].rooms[0].id, name: 'Гостевые покои' });
  use({ kind: 'opening', floorId: upper, point: { x: 12, y: 13 }, opening: 'window' });
  use({ kind: 'stairs', floorId, to: upper, point: { x: 16, y: 10 } });
  use({ kind: 'roof', shape: 'gable' });
  use({ kind: 'material', target: 'roof', value: 'weathered-slate@1' });
  return state;
}
