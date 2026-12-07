import { deepEqual, equal, notEqual, ok, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { assertDocument, changeBuilding, createDocument, duplicateBuilding, exampleTavern, inside, validContour, wallPieces, wallsFor } from './building.mjs';
import { camera, floorElevation } from './render.mjs';

const point = (x, y) => ({ x, y });
const rectangle = [point(4, 3), point(20, 3), point(20, 13), point(4, 13)];
const concave = [point(3, 3), point(21, 3), point(21, 8), point(12, 8), point(12, 14), point(3, 14)];
const apply = (state, kind, props = {}) => changeBuilding(state, { kind, ...props });

test('creating a valid contour creates one shared foundation and a first floor', () => {
  const baseline = createDocument();
  const building = apply(baseline, 'contour', { points: concave });
  equal(baseline.floors.length, 0);
  equal(building.floors.length, 1);
  equal(building.floors[0].name, '1 этаж');
  deepEqual(building.contour, concave);
  equal(inside(point(15, 11), building.contour), false);
  equal(inside(point(9, 10), building.contour), true);
  throws(() => apply(building, 'room', { floorId: building.floors[0].id, a: point(10, 7), b: point(15, 11) }), /внутри контура/u);
});

test('diagonal, folded and crossing outlines are rejected', () => {
  equal(validContour([point(1, 1), point(5, 2), point(5, 8), point(1, 8)]), false);
  equal(validContour([point(1, 1), point(8, 1), point(3, 1), point(3, 6), point(1, 6)]), false);
  equal(validContour([point(2, 2), point(10, 2), point(10, 9), point(7, 9), point(7, 1), point(5, 1), point(5, 6), point(2, 6)]), false);
  throws(() => apply(createDocument(), 'contour', { points: [point(1, 1), point(5, 5)] }), /Контур/u);
});

test('openings create gaps only in the selected floor wall and reject overlap', () => {
  let state = apply(createDocument(), 'contour', { points: rectangle });
  state = apply(state, 'floor-add');
  const floorId = state.floors[0].id;
  state = apply(state, 'opening', { floorId, opening: 'window', point: point(11, 3) });
  state = apply(state, 'opening', { floorId, opening: 'door', point: point(16, 3) });
  const a = state.floors[0], b = state.floors[1];
  const wall = wallsFor(state, a)[0];
  deepEqual(wallPieces(wall, a).map(item => item.opening?.kind ?? 'wall'), ['wall', 'window', 'wall', 'door', 'wall']);
  equal(wallPieces(wallsFor(state, b)[0], b).length, 1);
  throws(() => apply(state, 'opening', { floorId, opening: 'door', point: point(16.2, 3) }), /уже есть проём/u);
  throws(() => apply(state, 'opening', { floorId, opening: 'door', point: point(4, 3) }), /углом стены/u);
});

test('stairs stay connected by floor ID, roofs follow the building and removing a floor removes its stairs', () => {
  let state = exampleTavern();
  const [first, second] = state.floors;
  deepEqual([state.stairs[0].from, state.stairs[0].to], [first.id, second.id]);
  equal(state.roof.buildingId, state.id);
  const roofId = state.roof.id;
  state = apply(state, 'roof', { shape: 'flat' });
  equal(state.roof.id, roofId);
  throws(() => apply(state, 'stairs', { floorId: first.id, to: first.id, point: point(16, 9) }), /соседние этажи/u);
  throws(() => apply(state, 'floor-delete', { floorId: first.id }), /верхний/u);
  state = apply(state, 'floor-delete', { floorId: second.id });
  equal(state.stairs.length, 0);
  equal(state.floors[0].id, first.id);
  equal(state.roof.buildingId, state.id);
});

test('copy and round trip preserve relationships while creating independent identities', () => {
  let state = exampleTavern();
  const room = state.floors[0].rooms[0];
  state = apply(state, 'opening', { floorId: state.floors[0].id, opening: 'door', point: point(room.x + 2, room.y) });
  const duplicate = duplicateBuilding(state);
  notEqual(duplicate.id, state.id);
  notEqual(duplicate.floors[0].rooms[0].id, room.id);
  equal(duplicate.floors[0].openings.at(-1).wallId, `${duplicate.floors[0].rooms[0].id}:0`);
  equal(duplicate.stairs[0].from, duplicate.floors[0].id);
  equal(duplicate.stairs[0].to, duplicate.floors[1].id);
  deepEqual(assertDocument(JSON.parse(JSON.stringify(duplicate))), duplicate);
  const invalid = structuredClone(duplicate);
  invalid.roof.buildingId = state.id;
  throws(() => assertDocument(invalid), /привязку/u);
});

test('both projections round-trip shared world coordinates and only dimetric renders floor elevation', () => {
  for (const view of ['top', 'dimetric']) {
    const cam = camera(866, 506, view);
    const model = point(13, 5);
    const first = cam.project(model, floorElevation(0));
    const second = cam.project(model, floorElevation(1));
    const hit = cam.worldPoint(second, floorElevation(1));
    ok(Math.abs(hit.x - model.x) < 1e-9 && Math.abs(hit.y - model.y) < 1e-9);
    if (view === 'top') deepEqual(first, second);
    else ok(second.y < first.y);
  }
});

test('material references stay scoped to the map, floor, room and roof', () => {
  const original = exampleTavern();
  const [first, second] = original.floors;
  const room = first.rooms[0];
  const next = apply(original, 'material', { target: 'room', floorId: first.id, id: room.id, value: 'packed-earth@1' });
  equal(next.floors[0].rooms[0].material, 'packed-earth@1');
  equal(next.floors[0].material, first.material);
  equal(next.floors[1].material, second.material);
  equal(next.roof.material, original.roof.material);
  equal(next.ground, original.ground);
  equal(original.floors[0].rooms[0].material, undefined);
  const duplicate = duplicateBuilding(JSON.parse(JSON.stringify(next)));
  equal(duplicate.floors[0].rooms[0].material, 'packed-earth@1');
  notEqual(duplicate.floors[0].rooms[0].id, room.id);
  equal(apply(next, 'material', { target: 'room', floorId: first.id, id: room.id, value: '' }).floors[0].rooms[0].material, undefined);
  throws(() => apply(next, 'material', { target: 'floor', floorId: first.id, value: 'spring-water@1' }), /свойства этажа/u);
  throws(() => apply(next, 'material', { target: 'ground', value: 'meadow-grass@22' }), /недоступна/u);
  throws(() => apply(next, 'material', { target: 'room', floorId: first.id, id: second.rooms[0].id, value: 'oak-planks@1' }), /Выберите комнату/u);
});

test('historic prototypes reopen with their original material aliases and no added fields', () => {
  const original = exampleTavern();
  delete original.ground;
  original.floors[0].material = 'timber';
  original.floors[1].material = 'tiles';
  delete original.floors[0].rooms[1].material;
  original.roof.material = 'slate';
  const decoded = JSON.parse(JSON.stringify(original));
  deepEqual(assertDocument(decoded), original);
  equal(duplicateBuilding(decoded).floors[1].material, 'tiles');
});
