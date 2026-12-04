import { describe, expect, it } from 'vitest';
import { mapDocumentSchema, newMap, type MapDocument, type MapElement } from '@nri/contracts/map-studio';
import { moveElements } from './editorModel';
import { framePoint, selectionFrame, transformSelection } from './selectionTransform';

const prop = (x: number, y: number): Extract<MapElement, {kind: 'PROP'}> => ({
  id: crypto.randomUUID(), kind: 'PROP', layer: 'NATURE', asset: 'oak', at: { x, y },
  width: 40, depth: 20, rotation: 90, elevation: 50, order: 0,
});

describe('saved map selection transforms', () => {
  it('resizes around the anchor on the rotated local width axis in either projection', () => {
    const tree = prop(200, 200);
    for (const projection of ['TOP_DOWN','DIMETRIC'] as const) {
      const doc = { ...newMap('Trees'), projection, elements: [tree] };
      const frame = selectionFrame(doc.elements, [])!;
      const end = framePoint(frame, 2, 0);
      const next = transformSelection(doc, new Set([tree.id]), frame, 'width', framePoint(frame,1,0), end, false, false, false);
      expect(next.elements[0]).toMatchObject({ id: tree.id, at: tree.at, rotation: 90, width: 80, depth: 20 });
      expect(mapDocumentSchema.safeParse(next).success).toBe(true);
      expect(tree.width).toBe(40);
    }
  });
  it('rotates group centers, orientations and a light through the same angle', () => {
    const doc = newMap('Group');
    const left = prop(100, 200), right = prop(300, 200);
    const light = {id: crypto.randomUUID(), position: {x: 150, y: 200}, radius: 64, intensity: 1, tint: '#ffffff'};
    doc.elements = [left, right]; doc.lighting.lights = [light];
    const frame = selectionFrame(doc.elements, [light])!;
    const next = transformSelection(doc, new Set([left.id, right.id, light.id]), frame, 'rotate', {x:300,y:200}, {x:200,y:300}, true, true, false);
    expect(next.elements[0]).toMatchObject({ at: {x:200,y:100}, rotation:180 });
    expect(next.elements[1]).toMatchObject({ at: {x:200,y:300}, rotation:180 });
    expect(next.lighting.lights[0]?.position).toEqual({ x:200, y:150 });
  });
  it('moves a mixed selection to a common boundary while respecting layer locks', () => {
    const doc = newMap('Edge', 256, 256);
    const tree = prop(200, 150), light = {id:crypto.randomUUID(),position:{x:240,y:160},radius:64,intensity:1,tint:'#ffffff'};
    doc.elements.push(tree); doc.lighting.lights.push(light);
    const ids = new Set([tree.id, light.id]);
    expect(moveElements(doc, ids, 300, 20).elements[0]).toMatchObject({at:{x:216,y:170}});
    doc.layers.find(layer => layer.id === 'LIGHTING')!.locked = true;
    const next = moveElements(doc, ids, 300, 20);
    expect(next.elements[0]).toMatchObject({at:{x:256,y:170}});
    expect(next.lighting.lights[0]).toEqual(light);
  });
  it('moves one existing path control point without changing the others', () => {
    const doc: MapDocument = newMap('Path');
    const road: MapElement = { id: crypto.randomUUID(), kind:'PATH', layer:'ROADS', points:[{x:36,y:40},{x:120,y:160}], smooth:true, width:16, material:'earth' };
    doc.elements.push(road);
    const next = transformSelection(doc, new Set([road.id]), selectionFrame([road],[])!, 'point-1', road.points[1]!, {x:140,y:141}, false, false, true);
    expect(next.elements[0]).toMatchObject({id:road.id, points:[road.points[0],{x:144,y:144}]});
  });
});
