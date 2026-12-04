import { expect, it } from 'vitest';
import { mapDocumentSchema, newMap, simpleRoom, splitMapBarrier } from '@nri/contracts/map-studio';
import { addRoom } from './editorModel';
import { canEditRoomVertex, moveRoomVertex } from './roomVertices';

it('rejects crossed or degenerate room boundaries and accepts a concave perimeter', () => {
  const shape = [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 120 }, { x: 50, y: 64 }, { x: 0, y: 120 }];
  expect(simpleRoom(shape)).toBe(true);
  expect(simpleRoom([shape[0]!, shape[2]!, shape[1]!, shape[4]!])).toBe(false);
  expect(simpleRoom([shape[0]!, shape[1]!, shape[1]!, shape[2]!])).toBe(false);
  const id = crypto.randomUUID();
  expect(mapDocumentSchema.safeParse({ ...newMap('Boundary'), elements: [{ id, roomId: id, kind: 'AREA', material: 'wood', layer: 'FLOORS',
    points: [shape[0], shape[2], shape[1], shape[4]] }] }).success).toBe(false);
});

it('moves exactly the two neighbouring walls and protects locked or opened edges', () => {
  const doc = { ...newMap('Courtyard'), elements: addRoom({ x: 40, y: 40 }, { x: 200, y: 200 }, 'tile', 'FLOORS') };
  const floor = doc.elements.find(e => e.kind === 'AREA')!;
  expect(canEditRoomVertex(doc, floor, 0)).toBe(true);
  const moved = moveRoomVertex(doc, floor, 0, { x: 20, y: 50 });
  expect(moved.elements.filter((e,i) => e !== doc.elements[i])).toHaveLength(3);
  doc.layers.find(l => l.id === 'WALLS')!.locked = true;
  expect(moveRoomVertex(doc, floor, 0, { x: 20, y: 50 })).toBe(doc);
  doc.layers.find(l => l.id === 'WALLS')!.locked = false;
  const wall = doc.elements.find(e => e.kind === 'BARRIER')!;
  const door = splitMapBarrier(wall, { x: 120, y: 40 }, 'DOOR', 36, () => crypto.randomUUID())!;
  const opened = { ...doc, elements: [...doc.elements.filter(e => e !== wall), ...door] };
  expect(canEditRoomVertex(opened, floor, 0)).toBe(false);
  expect(canEditRoomVertex(opened, floor, 2)).toBe(true);
});
