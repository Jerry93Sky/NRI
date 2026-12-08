import { buildingRoofAppearance } from '@nri/contracts/map-art';
import { floorRootId, unlinkedFloors, type MapBuilding, type MapDocument } from '@nri/contracts/map-studio';

export function playableMapLevels(source: MapDocument) {
  const buildings = source.buildings ?? [];
  if (buildings.some(building => unlinkedFloors(building).length)) return;
  const levels = buildings.flatMap(building => building.floors.slice(1).map(floor => ({
    floorId: floor.id, title: (building.name + ' · ' + floor.name).slice(0, 80),
  })));
  if (levels.length > 12) return;
  return [{ title: source.title, floorId: undefined }, ...levels].map(level => ({
    ...level,
    document: {
      ...source, buildings: undefined, fog: buildings.length > 0 || source.fog,
      elements: source.elements.filter(item => item.floorId === level.floorId).map(item => ({ ...item, floorId: undefined })),
      lighting: { ...source.lighting, lights: source.lighting.lights.filter(light => light.floorId === level.floorId)
        .map(({ floorId: _floor, ...light }) => light) },
    },
  }));
}

export function levelDecoration(buildings: MapBuilding[], levelId?: string) {
  return buildings.flatMap(building => {
    const stairs = building.stairs.flatMap(link => {
      const starts = floorRootId(building, link.fromLevelId) === levelId;
      if (!starts && floorRootId(building, link.toLevelId) !== levelId) return [];
      const p = starts ? link.from : link.to;
      return [{ x: p.x - 19, y: p.y - 16, width: 38, height: 32, rotation: 0, zIndex: 2,
        mapAppearance: { asset: 'steps' as const, elevation: 18 } }];
    });
    const roof = building.roof;
    if (levelId || !roof?.visible) return stairs;
    const floor = building.floors[0]!;
    const x = Math.min(...floor.contour.map(p => p.x)), y = Math.min(...floor.contour.map(p => p.y));
    const width = Math.max(...floor.contour.map(p => p.x)) - x, height = Math.max(...floor.contour.map(p => p.y)) - y;
    const envelope = buildingRoofAppearance(building, roof);
    return [...stairs, { x, y, width, height, rotation: 0, zIndex: 200,
      mapAppearance: { asset: 'roof' as const, elevation: envelope.height, roof: envelope } }];
  });
}
