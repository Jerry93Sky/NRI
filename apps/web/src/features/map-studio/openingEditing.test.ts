import { describe, expect, it } from 'vitest';
import { mapDocumentSchema, newMap, splitMapBarrier, type MapBarrier, type MapDocument, type MapElement } from '@nri/contracts/map-studio';
import { linkRoomPerimeter, moveAttachedOpening, removeMapSelection, resizeAttachedOpening, roomSelection } from './openingEditing';

const id = () => crypto.randomUUID();
function wall(x: number, y: number, x2: number, y2: number): MapBarrier {
  return { kind: 'BARRIER', id: id(), layer: 'WALLS', elevation: 52, thickness: 8, obstacle: { kind: 'WALL', visibility: 'STANDARD',
    doorState: null, blocksMovement: true, blocksVision: true, start: { x, y }, end: { x: x2, y: y2 } } };
}
function split() {
  const parent = wall(100, 100, 340, 220);
  const elements = splitMapBarrier(parent, { x: 220, y: 160 }, 'DOOR', 48, id)!;
  return { doc: { ...newMap('Studio'), elements } as MapDocument, door: elements[1]!, before: elements[0]!, after: elements[2]! };
}
describe('wall and floor ownership in Map Studio', () => {
  it('moves and resizes a diagonal opening while the outer wall endpoints stay fixed', () => {
    const { doc, door, before, after } = split();
    const moved = moveAttachedOpening(doc, door.id, 12, 6)!;
    const resized = resizeAttachedOpening(moved, door.id, 80)!;
    const parts = resized.elements.filter(e => e.kind === 'BARRIER');
    expect(mapDocumentSchema.safeParse(resized).success).toBe(true);
    expect(parts[0]!.obstacle.start).toEqual(before.obstacle.start);
    expect(parts[2]!.obstacle.end).toEqual(after.obstacle.end);
    expect(parts[0]!.obstacle.end).toEqual(parts[1]!.obstacle.start);
    expect(parts[1]!.obstacle.end).toEqual(parts[2]!.obstacle.start);
    expect(Math.hypot(parts[1]!.obstacle.end.x - parts[1]!.obstacle.start.x, parts[1]!.obstacle.end.y - parts[1]!.obstacle.start.y)).toBeCloseTo(80);
  });
  it('restores a wall inside the deleted opening and preserves the immutable prior document', () => {
    const { doc, door, before, after } = split();
    const unrelated = wall(0, 0, 100, 40);
    doc.elements.push(unrelated);
    const next = removeMapSelection(doc, new Set([door.id]));
    expect(next.elements).toContain(before);
    expect(next.elements).toContain(after);
    expect(next.elements).toContain(unrelated);
    expect(next.elements).not.toContain(door);
    expect(next.elements.some(e => e.kind === 'BARRIER' && e.obstacle.kind === 'WALL' && e.obstacle.start === door.obstacle.start &&
      e.obstacle.end === door.obstacle.end)).toBe(true);
    expect(doc.elements).toContain(door);
  });
  it('leaves locked adjacent segments fixed', () => {
    const { doc, door } = split();
    doc.layers.find(l => l.id === 'WALLS')!.locked = true;
    expect(moveAttachedOpening(doc, door.id, 40, 0)).toBe(doc);
    expect(removeMapSelection(doc, new Set([door.id])).elements).toEqual(doc.elements);
  });
  it('links an explicitly selected legacy perimeter and ignores nearby independent geometry', () => {
    const floor: MapElement = { id: id(), layer: 'FLOORS', material: 'wood', kind: 'AREA',
      points: [{ x: 30, y: 40 }, { x: 180, y: 40 }, { x: 180, y: 200 }, { x: 30, y: 200 }] };
    const walls = floor.points.map((a, i) => { const b = floor.points[(i + 1) % 4]!; return wall(a.x, a.y, b.x, b.y); });
    const independent = wall(0, 0, 30, 40);
    const doc = { ...newMap('Room'), elements: [floor, ...walls, independent] };
    const linked = linkRoomPerimeter(doc, floor)!;
    expect(roomSelection(linked, new Set([floor.id]))).toEqual(new Set([floor, ...walls].map(e => e.id)));
    expect(removeMapSelection(linked, new Set([floor.id])).elements).toEqual([independent]);
    doc.elements.push({ ...walls[0]!, id: id() });
    expect(linkRoomPerimeter(doc, floor)).toBeNull();
  });
});
