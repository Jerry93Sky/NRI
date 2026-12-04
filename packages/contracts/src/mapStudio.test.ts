import { describe, expect, it } from 'vitest';
import { renderMapSvg } from './mapArt.js';
import { fitMapPoint, mapDocumentSchema, mapProjectPoint, mapUnprojectPoint, newMap, projectedMapBounds, splitMapBarrier, type MapBarrier } from './mapStudio.js';

const id = (n: number) => '93418dd4-30f5-4e31-b56c-' + String(n).padStart(12, '0');
const wall: MapBarrier = {
  id: id(1), layer: 'WALLS', kind: 'BARRIER', elevation: 52, thickness: 8,
  obstacle: { start: { x: 200, y: 48 }, end: { x: 200, y: 480 }, kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksMovement: true, blocksVision: true },
};

describe('versioned map document', () => {
  it('projects both ways with visual elevation and unchanged ground distances', () => {
    const position = { x: 678.25, y: 424.5 };
    expect(mapUnprojectPoint(mapProjectPoint(position, 'DIMETRIC', 67), 'DIMETRIC', 67)).toEqual(position);
    expect(mapProjectPoint(position, 'TOP_DOWN', 67)).toEqual(position);
    expect(projectedMapBounds(1024, 768, 'DIMETRIC')).toEqual({ x: -768, y: 0, width: 1792, height: 896 });
    expect(fitMapPoint({ x: 68, y: 104 }, newMap('Map'))).toEqual({ x: 48, y: 96 });
  });
  it('splits a wall into a contiguous opening with canonical door or window state', () => {
    const at = { x: 200, y: 240 };
    let serial = 1;
    const opened = splitMapBarrier(wall, at, 'DOOR', 48, () => id(++serial))!;
    expect(opened.map(item => item.obstacle.kind)).toEqual(['WALL', 'DOOR', 'WALL']);
    expect(opened[0]!.obstacle.end).toEqual(opened[1]!.obstacle.start);
    expect(opened[2]!.obstacle.start).toEqual(opened[1]!.obstacle.end);
    expect(opened[1]!.obstacle.doorState).toBe('CLOSED');
    expect(splitMapBarrier(wall, wall.obstacle.start, 'DOOR', 48, () => id(++serial))).toBeNull();
    expect(splitMapBarrier(wall, at, 'WINDOW', 48, () => id(++serial))![1]!.obstacle.blocksVision).toBe(false);
    expect(mapDocumentSchema.safeParse({ ...newMap('Room'), elements: opened }).success).toBe(true);
  });
  it('rejects invalid format, duplicate segments, and attempts to make GM layers public', () => {
    const doc = newMap('Map');
    expect(mapDocumentSchema.safeParse({ ...doc, format: 2 }).success).toBe(false);
    expect(mapDocumentSchema.safeParse({ ...doc, elements: [wall, { ...wall, id: id(2) }] }).success).toBe(false);
    expect(mapDocumentSchema.safeParse({ ...doc, layers: doc.layers.map(layer => ({ ...layer, private: false })) }).success).toBe(false);
    expect(mapDocumentSchema.safeParse({ ...doc, projectionLock: 'DIMETRIC' }).success).toBe(false);
  });
  it('removes private paint and props from public render before serializing', () => {
    const doc = newMap('Map');
    const secret = { ...wall, layer: 'GM_GEOMETRY' as const };
    expect(renderMapSvg({ ...doc, elements: [secret] }, { projection: 'TOP_DOWN' })).toEqual(renderMapSvg(doc, { projection: 'TOP_DOWN' }));
    expect(renderMapSvg({ ...doc, elements: [secret] }, { projection: 'TOP_DOWN', studio: true })).not.toEqual(renderMapSvg(doc, { projection: 'TOP_DOWN', studio: true }));
  });
});
