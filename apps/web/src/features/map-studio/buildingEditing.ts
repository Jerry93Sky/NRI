import {
  buildingContainsGeometry, floorRootId, mapDocumentSchema, rectangularRoof, simpleRoom,
  type BuildingFloor, type MapBuilding, type MapDocument, type MapElement, type MapMaterial, type MapPoint,
} from '@nri/contracts/map-studio';
import { uid } from './editorModel';

export type BuildingSelection = { buildingId: string; levelId: string };
export const floorElements = (doc: MapDocument, floorId?: string) => doc.elements.filter(item => item.floorId === floorId);

export function floorView(doc: MapDocument, floorId?: string): MapDocument {
  if (!doc.buildings?.length) return doc;
  return { ...doc, buildings: undefined, elements: floorElements(doc, floorId).map(item => item.floorId ? { ...item, floorId: undefined } : item),
    lighting: { ...doc.lighting, lights: doc.lighting.lights.filter(light => light.floorId === floorId).map(light => light.floorId ? { ...light, floorId: undefined } : light) } };
}

export function mergeFloor(doc: MapDocument, next: MapDocument, floorId?: string): MapDocument {
  if (!doc.buildings?.length) return next;
  const elements = next.elements.map(item => item.floorId === floorId ? item : { ...item, floorId });
  const lights = next.lighting.lights.map(light => light.floorId === floorId ? light : { ...light, floorId });
  return { ...next, buildings: doc.buildings, elements: [...doc.elements.filter(item => item.floorId !== floorId), ...elements],
    lighting: { ...next.lighting, lights: [...doc.lighting.lights.filter(light => light.floorId !== floorId), ...lights] } };
}

function perimeter(floor: BuildingFloor, floorId: string | undefined, material: MapMaterial, resourceId?: string): MapElement[] {
  return [
    { id: floor.surfaceId, title: floor.name, kind: 'AREA', layer: 'FLOORS', points: floor.contour, material, resourceId, floorId },
    ...floor.contour.map((start, i): MapElement => ({
      id: uid(), kind: 'BARRIER', layer: 'WALLS', roomId: floor.surfaceId, floorId, elevation: floor.height, thickness: 9,
      obstacle: { kind: 'WALL', visibility: 'STANDARD', doorState: null, blocksMovement: true, blocksVision: true, start, end: floor.contour[(i + 1) % floor.contour.length]! },
    })),
  ];
}

export function addBuilding(doc: MapDocument, contour: MapPoint[], name: string, levelName: string, material: MapMaterial, resourceId?: string) {
  if (!simpleRoom(contour) || doc.layers.some(layer => (layer.id === 'FLOORS' || layer.id === 'WALLS') && layer.locked)) return;
  const floor: BuildingFloor = { id: uid(), surfaceId: uid(), contour, height: 72, ceiling: true, name: levelName };
  const building: MapBuilding = { id: uid(), name, floors: [floor], stairs: [] };
  const next = { ...doc, buildings: [...doc.buildings ?? [], building], elements: [...doc.elements, ...perimeter(floor, undefined, material, resourceId)] };
  if (mapDocumentSchema.safeParse(next).success) return { document: next, building, floor };
}

export function updateBuilding(doc: MapDocument, building: MapBuilding): MapDocument {
  return { ...doc, buildings: doc.buildings?.map(value => value.id === building.id ? building : value) };
}

export function createFloor(doc: MapDocument, building: MapBuilding, source: BuildingFloor, name: string, copy: boolean) {
  const priorId = floorRootId(building, source.id);
  const elements = floorElements(doc, priorId);
  const sourceSurface = elements.find(item => item.id === source.surfaceId && item.kind === 'AREA');
  if (sourceSurface?.kind !== 'AREA' || building.floors.length >= 6) return;
  const floor = { ...source, name, id: uid(), surfaceId: uid() };
  const roomPieces = elements.filter(item => item.id === source.surfaceId || item.roomId === source.surfaceId
    || (item.kind !== 'AREA' || item.id !== source.surfaceId) && buildingContainsGeometry(source.contour, item.kind === 'PROP' ? [item.at]
      : item.kind === 'BARRIER' ? [item.obstacle.start, item.obstacle.end] : item.points));
  const ids = new Map(roomPieces.map(item => [item.id, item.id === source.surfaceId ? floor.surfaceId : uid()]));
  const groups = new Map<string, string>();
  const items = copy ? roomPieces.map(item => {
    if (item.groupId && !groups.has(item.groupId)) groups.set(item.groupId, uid());
    if (item.kind === 'BARRIER' && item.wallRunId && !groups.has(item.wallRunId)) groups.set(item.wallRunId, uid());
    return { ...item, ...(item.id === source.surfaceId && { title: floor.name }), id: ids.get(item.id)!, floorId: floor.id, roomId: item.roomId ? ids.get(item.roomId) : undefined,
      groupId: item.groupId ? groups.get(item.groupId) : undefined,
      ...(item.kind === 'BARRIER' && { wallRunId: item.wallRunId ? groups.get(item.wallRunId) : undefined }) };
  }) : perimeter(floor, floor.id, sourceSurface.material, sourceSurface.resourceId);
  const lights = copy ? doc.lighting.lights.filter(light => light.floorId === priorId && buildingContainsGeometry(source.contour, [light.position]))
    .map(light => ({ ...light, id: uid(), floorId: floor.id })) : [];
  const next = { ...updateBuilding(doc, { ...building, floors: [...building.floors, floor] }),
    elements: [...doc.elements, ...items], lighting: { ...doc.lighting, lights: [...doc.lighting.lights, ...lights] } };
  if (mapDocumentSchema.safeParse(next).success) return { document: next, floor };
}

export function reshapeFloor(doc: MapDocument, building: MapBuilding, floor: BuildingFloor, contour: MapPoint[]) {
  if (!simpleRoom(contour)) return;
  const ownWalls = doc.elements.filter(item => item.kind === 'BARRIER' && item.roomId === floor.surfaceId);
  if (ownWalls.some(item => item.kind === 'BARRIER' && (item.obstacle.kind !== 'WALL' || item.locked))) return;
  const surface = doc.elements.find(item => item.id === floor.surfaceId);
  if (surface?.kind !== 'AREA' || surface.locked) return;
  const updated = { ...floor, contour };
  if (building.roof && building.roof.profile !== 'FLAT' && building.floors.at(-1)?.id === floor.id && !rectangularRoof(contour)) return;
  const retired = new Set([floor.surfaceId, ...ownWalls.map(item => item.id)]);
  const next = { ...updateBuilding(doc, { ...building, floors: building.floors.map(value => value.id === floor.id ? updated : value) }),
    elements: [...doc.elements.filter(item => !retired.has(item.id)), ...perimeter(updated, surface.floorId, surface.material, surface.resourceId)] };
  if (mapDocumentSchema.safeParse(next).success) return next;
}

export function removeFloor(doc: MapDocument, building: MapBuilding, levelId: string) {
  if (building.floors[0]?.id === levelId || doc.elements.some(item => item.floorId === levelId && item.locked)) return;
  const floors = building.floors.filter(value => value.id !== levelId);
  const valid = new Set(floors.slice(1).map((value, i) => floors[i]!.id + value.id));
  const stairs = building.stairs.filter(link => valid.has(link.fromLevelId + link.toLevelId));
  const roof = building.roof && building.roof.profile !== 'FLAT' && !rectangularRoof(floors.at(-1)!.contour)
    ? { ...building.roof, profile: 'FLAT' as const } : building.roof;
  return { ...updateBuilding(doc, { ...building, floors, stairs, roof }),
    elements: floorElements(doc).concat(doc.elements.filter(item => item.floorId && item.floorId !== levelId)),
    lighting: { ...doc.lighting, lights: doc.lighting.lights.filter(light => light.floorId !== levelId) } };
}
