import { expect, it } from 'vitest';
import { newMap, splitMapBarrier, type MapBarrier } from '@nri/contracts/map-studio';
import { mergedWall, replaceOpening, splitWall } from './wallSegmentEditing';
import { moveAttachedOpening } from './openingEditing';

function wall(x: number, y: number, x2: number, y2: number): MapBarrier {
  return { id: crypto.randomUUID(), kind: 'BARRIER', layer: 'WALLS', elevation: 70, thickness: 5, finish: 'timber',
    obstacle: { start: { x, y }, end: { x: x2, y: y2 }, kind: 'WALL', visibility: 'STANDARD', doorState: null, blocksMovement: true, blocksVision: true } };
}
it('splits a free diagonal wall at the requested fraction and rejoins in either order', () => {
  const a = wall(10, 15, 110, 75), doc = { ...newMap('Wall'), elements: [a] };
  const split = splitWall(doc, a, 35)!;
  const [first, second] = split.document.elements as MapBarrier[];
  expect(first!.id).toBe(a.id);
  expect(second!.id).not.toBe(a.id);
  expect(second!.obstacle.start).toEqual({ x: 45, y: 36 });
  expect(mergedWall(split.document, first!, second!)?.obstacle).toEqual(a.obstacle);
  expect(mergedWall(split.document, second!, first!)?.obstacle).toEqual(a.obstacle);
  expect(doc.elements).toEqual([a]);
});
it('refuses to merge through a junction or across distinct gameplay settings or wall ownership', () => {
  const a = wall(0, 0, 64, 0), b = wall(64, 0, 128, 0), cross = wall(64, 0, 64, 64);
  let doc = { ...newMap('Crossing'), elements: [a, b, cross] };
  expect(mergedWall(doc, a, b)).toBeNull();
  doc.elements = [a, b]; b.obstacle.blocksVision = false;
  expect(mergedWall(doc, a, b)).toBeNull();
  b.obstacle.blocksVision = true; b.roomId = crypto.randomUUID();
  expect(mergedWall(doc, a, b)).toBeNull();
  delete b.roomId; doc.layers.find(l => l.id === a.layer)!.locked = true;
  expect(splitWall(doc, a, 50)).toBeNull();
  expect(mergedWall(doc, a, b)).toBeNull();
});
it('converts an attached opening both ways with stable identity, selected privacy and valid door state', () => {
  const a = wall(0, 0, 400, 0);
  const elements = splitMapBarrier(a, { x: 200, y: 0 }, 'DOOR', 48, () => crypto.randomUUID())!;
  const doc = { ...newMap('Passage'), elements }, door = elements[1]!;
  const window = replaceOpening(doc, door, 'WINDOW', { blocksMovement: false, blocksVision: false, visibility: 'SECRET', doorState: 'OPEN' });
  const w = window.elements.find((e): e is MapBarrier => e.id === door.id)!;
  expect(w.obstacle).toMatchObject({ kind: 'WINDOW', start: door.obstacle.start, end: door.obstacle.end, doorState: null, visibility: 'SECRET', blocksMovement: false, blocksVision: false });
  expect(w.wallRunId).toBe(door.wallRunId);
  expect(moveAttachedOpening(window, w.id, 12, 0)?.elements[0]).not.toEqual(window.elements[0]);
  const restored = replaceOpening(window, w, 'DOOR', { blocksMovement: true, blocksVision: true, visibility: 'SECRET', doorState: 'LOCKED' });
  expect((restored.elements[1] as MapBarrier).obstacle.doorState).toBe('LOCKED');
});
