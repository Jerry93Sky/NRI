import { describe, expect, it } from 'vitest';
import { mapDecorationImage, mapImageFrame, mapPropArtwork, renderMapSvg } from './mapArt.js';
import { scenePropAppearance } from './mapSceneChanges.js';
import { fitMapPoint, mapDocumentSchema, mapProjectPoint, mapUnprojectPoint, newMap, paintedTravelProps, projectedMapBounds, splitMapBarrier, type MapBarrier } from './mapStudio.js';

const id = (n: number) => '93418dd4-30f5-4e31-b56c-' + String(n).padStart(12, '0');
const wall: MapBarrier = {
  id: id(1), layer: 'WALLS', kind: 'BARRIER', elevation: 52, thickness: 8,
  obstacle: { start: { x: 200, y: 48 }, end: { x: 200, y: 480 }, kind: 'WALL', doorState: null, visibility: 'STANDARD', blocksMovement: true, blocksVision: true },
};

describe('versioned map document', () => {
  it('pins imported art to its normalized image point in both projections and retains the legacy automatic offset', () => {
    const doc = newMap('Origin');
    const image = mapDecorationImage('boulder', 'painted', 'TOP_DOWN')!;
    const resource = { id: id(2), name: 'Marker', kind: 'PROP', rights: 'OWNED', width: 40, depth: 20, elevation: 25,
      top: image, anchorX: 0, anchorY: 1 } as const;
    const prop = { id: id(1), kind: 'PROP', asset: 'boulder', layer: 'NATURE', at: { x: 150, y: 120 },
      width: 40, depth: 20, elevation: 25, rotation: 40, order: 0, resourceId: resource.id } as const;
    doc.resources = [resource]; doc.elements = [prop];
    expect(mapDocumentSchema.safeParse(doc).success).toBe(true);
    expect(mapDocumentSchema.safeParse({ ...doc, resources: [{ ...resource, anchorY: 1.01 }] }).success).toBe(false);
    for (const projection of ['TOP_DOWN', 'DIMETRIC'] as const) {
      const appearance = scenePropAppearance(doc, prop, projection);
      expect(appearance).toMatchObject({ anchorX: 0, anchorY: 1 });
      const frame = mapImageFrame(projection, prop.width, prop.depth, prop.elevation, prop.rotation, appearance);
      expect(frame).toMatchObject({ anchorX: 0, anchorY: 1, centerY: 0 });
      expect(renderMapSvg(doc, { projection })).toContain('x="0" y="-' + frame.height + '" width="' + frame.width + '"');
    }
    expect(mapImageFrame('DIMETRIC', 40, 20, 25, 0)).toMatchObject({ centerY: -12.5, anchorX: .5, anchorY: .5 });
    expect(mapImageFrame('TOP_DOWN', 40, 20, 25, 40)).toMatchObject({ centerY: 0, anchorX: .5, anchorY: .5, rotation: 40 });
  });
  it('uses a distinct, projection-specific painted sprite for each travel kit item', () => {
    const doc = newMap('Travel kit');
    let serial = 0;
    for (const asset of paintedTravelProps) doc.elements.push({ id: id(++serial), layer: 'NATURE', kind: 'PROP', at: { x: 90 * (serial % 8 + 1), y: 90 * Math.ceil(serial / 8) },
      asset, width: 50, depth: 44, elevation: 25, rotation: 0, order: 0 });
    expect(mapDocumentSchema.safeParse(doc).success).toBe(true);
    for (const projection of ['TOP_DOWN', 'DIMETRIC'] as const) {
      const svg = renderMapSvg(doc, { projection });
      for (const asset of paintedTravelProps) {
        expect(svg).toContain(mapDecorationImage(asset, undefined, projection));
        expect(svg).toContain('href="#figure-' + asset + '"');
        expect(svg).not.toContain(mapDecorationImage(asset, undefined, projection === 'TOP_DOWN' ? 'DIMETRIC' : 'TOP_DOWN'));
      }
    }
  });
  it('keeps instance finishes compatible, optional and independent of the catalog', () => {
    const doc = newMap('Objects');
    const tree = { id: id(1), kind: 'PROP', layer: 'NATURE', asset: 'oak', at: { x: 120, y: 120 }, width: 80, depth: 63, elevation: 72, rotation: 0, order: 0 } as const;
    expect(mapDocumentSchema.parse({ ...doc, elements: [tree] }).elements[0]).toEqual(tree);
    const styled = { ...tree, id: id(2), finish: 'autumn', flipX: true, opacity: .6 } as const;
    expect(mapDocumentSchema.parse({ ...doc, elements: [tree, styled] }).elements).toEqual([tree, styled]);
    expect(mapDocumentSchema.safeParse({ ...doc, elements: [{ ...tree, finish: 'iron' }] }).success).toBe(false);
    for (const projection of ['TOP_DOWN', 'DIMETRIC'] as const) {
      expect(renderMapSvg({ ...doc, elements: [styled] }, { projection })).toContain('#bb6936');
      expect(mapPropArtwork('oak', projection, 80, 63, 72, 0, { flipX: true })).not.toEqual(mapPropArtwork('oak', projection, 80, 63, 72, 0));
    }
  });
  it('embeds a single paired figure per admitted image and discards private resources before rendering', () => {
    const doc = newMap('Art');
    const image = mapDecorationImage('boulder', 'painted', 'TOP_DOWN')!;
    const side = mapDecorationImage('boulder', 'painted', 'DIMETRIC')!;
    expect(side).not.toEqual(image);
    const resource = { id: id(3), name: 'GM imported prop', kind: 'PROP', top: image, dimetric: side, width: 40, depth: 36, elevation: 20, rights: 'OWNED' } as const;
    const placed = { id: id(1), kind: 'PROP', layer: 'NATURE', resourceId: resource.id, asset: 'boulder', at: { x: 200, y: 200 }, width: 40, depth: 36, elevation: 20, rotation: 0, order: 0 } as const;
    const projected = renderMapSvg({ ...doc, resources: [resource], elements: [placed, { ...placed, id: id(2) }] }, { projection: 'DIMETRIC' });
    expect(projected.split(side)).toHaveLength(2);
    expect(projected).not.toContain(image);
    expect(renderMapSvg({ ...doc, resources: [resource], elements: [{ ...placed, layer: 'HIDDEN' }] }, { projection: 'TOP_DOWN' })).toEqual(renderMapSvg(doc, { projection: 'TOP_DOWN' }));
  });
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
