import { describe, expect, it } from 'vitest';
import { buildingContainsGeometry, buildingWallsCross, mapDocumentSchema, newMap, rectangularRoof, unlinkedFloors, type MapBuilding, type MapDocument } from './mapStudio.js';

const p = (x: number, y: number) => ({x,y});
const contour = [p(48,48), p(240,48), p(240,240), p(48,240)];
const id = () => crypto.randomUUID();

function buildingDraft(): { document: MapDocument; building: MapBuilding } {
  const floors = ['Ground floor', 'Floor 2'].map(name => ({ id:id(), surfaceId:id(), name, contour, height:64, ceiling:true }));
  const building = { id:id(), name:'Inn', floors, stairs:[] };
  const document = { ...newMap('Test map'), buildings:[building] };
  document.elements = floors.map((floor,i) => ({
    kind:'AREA', id: floor.surfaceId, layer:'FLOORS', material:'wood', points: floor.contour, floorId: i ? floor.id : undefined,
  }));
  return { document, building };
}

describe('revisioned building geometry', () => {
  it('preserves V1 maps and accepts independently editable floor surfaces', () => {
    expect(mapDocumentSchema.safeParse(newMap('Historic map')).success).toBe(true);
    const { document } = buildingDraft();
    expect(mapDocumentSchema.safeParse(document).success).toBe(true);
    expect(mapDocumentSchema.safeParse({ ...document, elements: document.elements.slice(1) }).success).toBe(false);
  });

  it('keeps disconnected drafts editable and reports invalid stair destinations', () => {
    const { document, building } = buildingDraft();
    const [ground, upper] = building.floors;
    expect(unlinkedFloors(building)).toEqual([upper]);
    const link = {id:id(), fromLevelId:ground!.id, toLevelId:upper!.id, from:p(96,96), to:p(96,96), radius:24, direction:'BOTH' as const, open:true};
    building.stairs.push(link);
    expect(unlinkedFloors(building)).toEqual([]);
    expect(mapDocumentSchema.safeParse(document).success).toBe(true);
    link.to = p(288, 96);
    expect(mapDocumentSchema.safeParse(document).success).toBe(false);
  });

  it('detects perpendicular crossings and collinear wall overlap, while allowing shared corners', () => {
    const barrier = {start:p(48,96), end:p(192,96)};
    expect(buildingWallsCross(barrier, {start:p(96,48), end:p(96,192)})).toBe(true);
    expect(buildingWallsCross(barrier, {start:p(96,96), end:p(240,96)})).toBe(true);
    expect(buildingWallsCross(barrier, {start:p(192,96), end:p(192,144)})).toBe(false);
  });

  it('rejects a room edge across a concave notch and checks the roof contour', () => {
    const concave = [p(48,48),p(240,48),p(240,240),p(168,240),p(168,96),p(120,96),p(120,240),p(48,240)];
    expect(buildingContainsGeometry(concave, [p(84,150),p(198,150)])).toBe(false);
    expect(rectangularRoof(concave)).toBeUndefined();
    expect(rectangularRoof(contour)).toEqual({left:48,right:240,top:48,bottom:240});
  });
});
