export { mapRouteSamples, mapRouteWidths, mapRouteRibbon } from '#map-routes';
import { buildingContains, buildingContainsGeometry, buildingWallsCross, mapBuildingSchema, rectangularRoof } from '#map-buildings';
export { buildingContains, buildingContainsGeometry, buildingWallsCross, floorRootId, rectangularRoof, roofProfiles, unlinkedFloors, type BuildingFloor, type BuildingRoof, type MapBuilding, type StairConnection } from '#map-buildings';
import { importedMapResourceSchema, mapMediaReference } from '#map-resources';
export { importedMapResourceSchema, mapMediaCategory, mapMediaReference, mapMediaItemSchema, mapMediaCatalogSchema, type MapMediaItem } from '#map-resources';
export type { ImportedMapResource } from '#map-resources';
import { z } from 'zod';
import { createObstacleSchema, staticSceneLightSchema, segmentFitsScene } from '@nri/contracts/geometry';

export const projections = ['TOP_DOWN', 'DIMETRIC'] as const;
export const mapProjectionSchema = z.enum(projections);
export type MapProjection = z.infer<typeof mapProjectionSchema>;
export const materialIds = ['grass', 'dryGrass', 'earth', 'mud', 'sand', 'stone', 'gravel', 'snow', 'marsh', 'litter', 'shallows', 'deepWater', 'wood', 'tile'] as const;
export const paintedTravelProps = [
  'mossStump', 'crankWell', 'supplyCrate', 'ochreTent', 'berryBush', 'bronzeChest',
  'deadSnag', 'fernClump', 'mossLog', 'flyAgaric', 'thornBramble', 'rockCairn',
  'grainSacks', 'rainBarrel', 'marketAwning', 'handcart', 'washingLine', 'beeSkep',
  'stoneSarcophagus', 'offeringAltar', 'brazier', 'brokenPillar', 'runeStone', 'ironGrate',
  'rolledBedroll', 'cookpot', 'firewoodStack', 'packBasket', 'leatherPavilion', 'campBench',
  'scribeDesk', 'apothecaryShelf', 'loom', 'ironAnvil', 'bakingOven', 'waterTrough',
] as const;
export function isPaintedTravelProp(asset: string): asset is typeof paintedTravelProps[number] {
  return paintedTravelProps.some(id => id === asset);
}
export const propIds = ['oak', 'pine', 'shrub', 'boulder', 'stump', 'log', 'flowers', 'mushrooms', 'bridge', 'fence', 'column', 'steps', 'roof', 'table', 'chair', 'bed', 'chest', 'barrel', 'crate', 'tent', 'campfire', 'well', 'cart', 'lantern', ...paintedTravelProps] as const;
export const layerKinds = ['BACKGROUND', 'TERRAIN', 'WATER', 'ROADS', 'FLOORS', 'NATURE', 'STRUCTURES', 'WALLS', 'OPENINGS', 'DECORATIONS', 'FURNITURE', 'ROOFS', 'LIGHTING', 'GM_GEOMETRY', 'HIDDEN'] as const;
const layerKind = z.enum(layerKinds);
const material = z.enum(materialIds);
const coord = z.number().min(0).max(4096);
const point = z.strictObject({ x: coord, y: coord });
const id = z.uuid();
const opacity = z.number().min(0).max(1);
const layer = z.strictObject({ id: layerKind, visible: z.boolean(), locked: z.boolean(), private: z.boolean(), opacity });
const item = { id, title: z.string().trim().min(1).max(64).optional(), floorId: id.optional(), hidden: z.boolean().optional(), locked: z.boolean().optional(), gmOnly: z.boolean().optional(),
  properties: z.array(z.strictObject({ key:z.string().trim().min(1).max(40), value:z.string().max(200) })).max(16)
    .refine(rows=>new Set(rows.map(r=>r.key)).size===rows.length).optional(), groupId: id.optional(), roomId: id.optional(), resourceId: id.optional(), layer: layerKind };
const size = z.number().min(1).max(4096);
const angle = z.number().min(-360).max(360);
const finish = z.enum(['autumn', 'frost', 'timber', 'masonry', 'thatch', 'terracotta', 'iron', 'painted']);
export type MapFinish = z.infer<typeof finish>;
export type MapAppearanceOptions = { finish?: MapFinish | undefined; flipX?: boolean | undefined; flipY?: boolean | undefined };
type BarrierFinishAsset = 'wall' | 'door' | 'window';
export function mapBarrierFinishAsset(kind: 'WALL' | 'DOOR' | 'WINDOW'): BarrierFinishAsset {
  return ({ WALL: 'wall', DOOR: 'door', WINDOW: 'window' } as const)[kind];
}
export function mapFinishesFor(asset: MapProp | BarrierFinishAsset): readonly MapFinish[] {
  if (isPaintedTravelProp(asset)) return [];
  switch (asset) {
    case 'oak': case 'pine': case 'shrub': case 'flowers': case 'mushrooms': return ['autumn', 'frost'];
    case 'roof': return ['thatch', 'terracotta', 'timber'];
    case 'wall': return ['masonry', 'timber', 'iron'];
    case 'boulder': return ['painted', 'masonry', 'frost'];
    case 'column': case 'well': case 'steps': return ['masonry', 'frost'];
    case 'tent': return ['frost', 'terracotta'];
    case 'campfire': case 'lantern': return ['iron', 'terracotta'];
    default: return ['timber', 'iron'];
  }
}
const surfaceStyle = { textureScale: z.number().min(.125).max(8).optional(), textureRotation: angle.optional() };
const element = z.discriminatedUnion('kind', [
  z.strictObject({ ...item, ...surfaceStyle, kind: z.literal('STROKE'), points: z.array(point).min(1).max(256), material, width: size, opacity, soft: z.boolean(), square: z.boolean() }),
  z.strictObject({ ...item, ...surfaceStyle, kind: z.literal('PATH'), edge: z.strictObject({ widthEnd: size, feather: z.number().min(0).max(64), shoulder: material }).optional(), cap: z.enum(['round','square','butt']).optional(), points: z.array(point).min(2).max(128), material, width: size, smooth: z.boolean() }),
  z.strictObject({ ...item, ...surfaceStyle, kind: z.literal('AREA'), points: z.array(point).min(3).max(32), material }),
  z.strictObject({ ...item, kind: z.literal('PROP'), at: point, asset: z.enum(propIds), width: size, depth: size, elevation: z.number().min(0).max(512), rotation: angle, order: z.number().int().min(-4096).max(4096), finish: finish.optional(), flipX: z.boolean().optional(), flipY: z.boolean().optional(), opacity: opacity.optional() }),
  z.strictObject({ ...item, kind: z.literal('BARRIER'), partition: z.literal(true).optional(), wallRunId: id.optional(), obstacle: createObstacleSchema, elevation: z.number().min(1).max(512), thickness: z.number().min(1).max(48), finish: finish.optional() }),
]);

export const mapLimits = { documentBytes: 512 * 1024, elements: 1024, projects: 100 } as const;
const mapDocumentFields = z.strictObject({
  format: z.literal(1),
  library: z.strictObject({
    prefab: z.boolean().optional(),
    folder: z.string().trim().max(64), category: z.string().trim().max(48),
    tags: z.array(z.string().trim().min(1).max(32)).max(12), favorite: z.boolean(),
  }).optional(),
  resources: z.array(importedMapResourceSchema).max(48).optional(),
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500),
  width: z.number().int().min(256).max(4096),
  height: z.number().int().min(256).max(4096),
  grid: z.strictObject({ size: z.number().int().min(8).max(256), snap: z.boolean(), units: z.number().min(.01).max(1000), label: z.string().trim().min(1).max(24) }),
  projection: mapProjectionSchema,
  projectionLock: mapProjectionSchema.nullable(),
  ground: material,
  seed: z.number().int().min(0).max(2147483647),
  layers: z.array(layer).length(layerKinds.length),
  elements: z.array(element).max(mapLimits.elements),
  buildings: z.array(mapBuildingSchema).max(12).optional(),
  lighting: z.strictObject({ ambient: z.enum(['DAY', 'NIGHT']), lights: z.array(staticSceneLightSchema.extend({ floorId: id.optional() })).max(96) }),
  collision: z.boolean(),
  fog: z.boolean(),
});

export const pinnedMapResourceSchema = importedMapResourceSchema.pick({ id: true, kind: true }).extend({ media: mapMediaReference });
const storedMapFields = mapDocumentFields.extend({
  resources: z.array(z.union([pinnedMapResourceSchema, importedMapResourceSchema])).max(48).optional(),
});
function validateMapDocument(doc: z.infer<typeof storedMapFields>, ctx: z.RefinementCtx) {
  const validPoint = (p: MapPoint) => p.x <= doc.width && p.y <= doc.height;
  const invalid = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
  if (new Set(doc.layers.map(({ id }) => id)).size !== layerKinds.length) invalid(['layers'], 'Layers must occur exactly once');
  if (doc.layers.some(layer => (layer.id === 'GM_GEOMETRY' || layer.id === 'HIDDEN') && !layer.private)) invalid(['layers'], 'GM layers must stay private');
  if (doc.projectionLock && doc.projectionLock !== doc.projection) invalid(['projection'], 'Projection is locked');
  const ids = new Set<string>();
  const resources = new Map(doc.resources?.map(resource => [resource.id, resource]));
  if (resources.size !== (doc.resources?.length ?? 0)) invalid(['resources'], 'Duplicate resource ID');
  const segments = new Set<string>();
  const floors = new Map<string, { contour: MapPoint[]; surfaceId: string }>();
  const byElement = new Map(doc.elements.map(value => [value.id, value]));
  const structureIds = new Set<string>();
  const floorSurfaces = new Set<string>();
  const uniqueStructure = (id: string) => {
    if (structureIds.has(id)) invalid(['buildings'], 'Duplicate building geometry ID');
    structureIds.add(id);
  };
  for (const [i, building] of (doc.buildings ?? []).entries()) {
    uniqueStructure(building.id);
    for (const [index, floor] of building.floors.entries()) {
      uniqueStructure(floor.id);
      uniqueStructure(floor.surfaceId);
      floorSurfaces.add(floor.surfaceId);
      if (!simpleRoom(floor.contour) || !floor.contour.every(validPoint)) invalid(['buildings', i, 'floors', index], 'Invalid floor contour');
      if (index) floors.set(floor.id, floor);
      const surface = byElement.get(floor.surfaceId);
      if (surface?.kind !== 'AREA' || surface.floorId !== (index ? floor.id : undefined) ||
        surface.points.length !== floor.contour.length || !surface.points.every((p, i) => p.x === floor.contour[i]!.x && p.y === floor.contour[i]!.y)) {
        invalid(['buildings', i, 'floors', index, 'surfaceId'], 'The floor requires its original surface and contour');
      }
    }
    if (building.roof) {
      uniqueStructure(building.roof.id);
      if (building.roof.profile !== 'FLAT' && !rectangularRoof(building.floors.at(-1)!.contour)) invalid(['buildings', i, 'roof'], 'Sloped roofs require a rectangular contour');
    }
    for (const link of building.stairs) {
      uniqueStructure(link.id);
      const from = building.floors.findIndex(floor => floor.id === link.fromLevelId);
      const to = building.floors.findIndex(floor => floor.id === link.toLevelId);
      if (from < 0 || to !== from + 1 || !buildingContains(building.floors[from]!.contour, link.from) || !buildingContains(building.floors[to]!.contour, link.to)) {
        invalid(['buildings', i, 'stairs'], 'Stairs must connect valid points on neighboring floors');
      }
    }
  }
  doc.elements.forEach((value, i) => {
    if (value.kind === 'AREA' && value.roomId === value.id && !simpleRoom(value.points)) invalid(['elements', i], 'Room perimeter must be simple');
    const floor = value.floorId && floors.get(value.floorId);
    if (value.floorId && !floor) invalid(['elements', i, 'floorId'], 'Unknown floor');
    if (floor && !buildingContainsGeometry(floor.contour, value.kind === 'PROP' ? [value.at] :
      value.kind === 'BARRIER' ? [value.obstacle.start, value.obstacle.end] : value.points)) invalid(['elements', i], 'Element outside floor');
    if (ids.has(value.id)) invalid(['elements', i, 'id'], 'Duplicate element ID');
    ids.add(value.id);
    if (value.resourceId && resources.get(value.resourceId)?.kind !== (value.kind === 'PROP' ? 'PROP' : 'MATERIAL')) invalid(['elements', i, 'resourceId'], 'Incompatible resource');
    if ((value.kind === 'BARRIER' || value.kind === 'PROP') && value.finish) {
      const asset = value.kind === 'PROP' ? value.asset : mapBarrierFinishAsset(value.obstacle.kind);
      if (!mapFinishesFor(asset).includes(value.finish)) invalid(['elements', i, 'finish'], 'Incompatible finish');
    }
    if (value.kind === 'BARRIER') {
      const { start, end } = value.obstacle;
      if (!segmentFitsScene(value.obstacle, doc.width, doc.height)) invalid(['elements', i], 'Barrier outside map');
      const key = (value.floorId ?? '') + '/' + [start.x + ':' + start.y, end.x + ':' + end.y].sort().join('/');
      if (segments.has(key)) invalid(['elements', i], 'Duplicate barrier');
      segments.add(key);
    } else if (!(value.kind === 'PROP' ? [value.at] : value.points).every(validPoint)) invalid(['elements', i], 'Element outside map');
  });
  if (floorSurfaces.size) {
    const barriers = doc.elements.filter(item => item.kind === 'BARRIER');
    for (const [i, item] of barriers.entries()) {
      if (!item.floorId && (!item.roomId || !floorSurfaces.has(item.roomId))) continue;
      if (barriers.some((other, j) => i !== j && item.floorId === other.floorId && buildingWallsCross(item.obstacle, other.obstacle))) {
        invalid(['elements'], 'Building walls intersect');
        break;
      }
    }
  }
  const lightCounts = new Map<string, number>();
  for (const light of doc.lighting.lights) {
    const key = light.floorId ?? '';
    const count = (lightCounts.get(key) ?? 0) + 1;
    lightCounts.set(key, count);
    if (count > 16) invalid(['lighting', 'lights'], 'Too many lights on one floor');
    const floor = light.floorId && floors.get(light.floorId);
    if (light.floorId && (!floor || !buildingContains(floor.contour, light.position))) invalid(['lighting', 'lights'], 'Light outside floor');
    if (ids.has(light.id)) invalid(['lighting','lights'], 'Duplicate map element ID');
    ids.add(light.id);
  }
  if (!doc.lighting.lights.every(({ position }) => validPoint(position))) invalid(['lighting'], 'Light outside map');
}

export const mapDocumentSchema = mapDocumentFields.superRefine(validateMapDocument);
export const storedMapDocumentSchema = storedMapFields.superRefine(validateMapDocument);
export type MapDocument = z.infer<typeof mapDocumentSchema>;
export type StoredMapDocument = z.infer<typeof storedMapDocumentSchema>;
export function pinMapDocument(document: MapDocument): StoredMapDocument {
  return { ...document, ...(document.resources && { resources: document.resources.map(resource => resource.media
    ? { id: resource.id, kind: resource.kind, media: resource.media } : resource) }) };
}
export type MapElement = MapDocument['elements'][number];
export type MapLayer = MapDocument['layers'][number];
export type MapPoint = z.infer<typeof point>;
export type MapMaterial = z.infer<typeof material>;
export type MapProp = typeof propIds[number];
export type MapImageAnchor = { anchorX?: number | undefined; anchorY?: number | undefined };
export type MapSceneAppearance = MapAppearanceOptions & MapImageAnchor & { roof?: MapRoofAppearance; sourceElementId?: string; asset: MapProp | 'wall'; elevation: number; image?: string | undefined };
export type MapRoofAppearance = { contour: MapPoint[]; footprint?: MapPoint[]; walls?: Array<{ contour: MapPoint[]; base: number; height: number }>; height: number; style: import('#map-buildings').BuildingRoof };
export const useSceneStairSchema = z.strictObject({ stairId: id, tokenId: id, expectedVersion: z.number().int().positive() });
export type SceneStairChoice = { stairId: string; tokenId: string; direction: 'UP' | 'DOWN' };
export type MapProjectRow = { library?: MapDocument['library']; projection?: MapProjection; id: string; title: string; revision: number; archivedAt: string | null; updatedAt: string };
export type MapProject = MapProjectRow & { document: MapDocument };
export const saveMapSchema = z.strictObject({ revision: z.number().int().min(1).max(2147483646), document: storedMapDocumentSchema });
export const archiveMapSchema = z.strictObject({ revision: z.number().int().min(1).max(2147483646), archived: z.boolean() });
export const publishMapSchema = z.strictObject({ revision: z.number().int().min(1).max(2147483646), campaignId: id, projection: mapProjectionSchema, requestId: id });

export function newMap(title: string, width = 1024, height = 768): MapDocument {
  return {
    format: 1, title, description: '', width, height, grid: { size: 48, snap: true, units: 5, label: 'ft' },
    projection: 'TOP_DOWN', projectionLock: null, ground: 'grass', seed: 183, elements: [],
    layers: layerKinds.map(id => ({ id, visible: true, locked: false, private: id === 'GM_GEOMETRY' || id === 'HIDDEN', opacity: 1 })),
    lighting: { ambient: 'DAY', lights: [] }, collision: true, fog: false,
  };
}

const polygonTolerance = .003;
const cross = (a: MapPoint, b: MapPoint, c: MapPoint) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function touches(a: MapPoint, b: MapPoint, c: MapPoint, d: MapPoint) {
  const boxOverlap = (a: number, b: number, c: number, d: number) => Math.max(Math.min(a, b), Math.min(c, d)) <= Math.min(Math.max(a, b), Math.max(c, d)) + polygonTolerance;
  if (!boxOverlap(a.x, b.x, c.x, d.x) || !boxOverlap(a.y, b.y, c.y, d.y)) return false;
  return cross(a, b, c) * cross(a, b, d) <= polygonTolerance && cross(c, d, a) * cross(c, d, b) <= polygonTolerance;
}

export function simpleRoom(points: MapPoint[]) {
  if (points.length < 3 || points.length > 32) return false;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!, c = points[(i + 2) % points.length]!;
    if (Math.hypot(a.x - b.x, a.y - b.y) < 4 || Math.abs(cross(a, b, c)) < polygonTolerance) return false;
    area += a.x * b.y - a.y * b.x;
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      if (touches(a, b, points[j]!, points[(j + 1) % points.length]!)) return false;
    }
  }
  return Math.abs(area) >= 64;
}

export function mapProjectPoint({ x, y }: MapPoint, projection: MapProjection, z = 0): MapPoint {
  return projection === 'DIMETRIC' ? { x: x - y, y: (x + y) / 2 - z } : { x, y };
}

export function mapUnprojectPoint({ x, y }: MapPoint, projection: MapProjection, z = 0): MapPoint {
  return projection === 'DIMETRIC' ? { x: y + z + x / 2, y: y + z - x / 2 } : { x, y };
}

export function projectedMapBounds(width: number, height: number, projection: MapProjection) {
  return projection === 'DIMETRIC'
    ? { x: -height, y: 0, width: width + height, height: (width + height) / 2 }
    : { x: 0, y: 0, width, height };
}

export function fitMapPoint(p: MapPoint, doc: Pick<MapDocument, 'width' | 'height' | 'grid'>, snap = doc.grid.snap): MapPoint {
  const bound = (value: number, max: number) => Math.min(max, Math.max(0, snap ? Math.round(value / doc.grid.size) * doc.grid.size : value));
  return { x: bound(p.x, doc.width), y: bound(p.y, doc.height) };
}

export type MapBarrier = Extract<MapElement, { kind: 'BARRIER' }>;
export function splitMapBarrier(wall: MapBarrier, at: MapPoint, openingKind: 'DOOR' | 'WINDOW', openingWidth: number, makeId: () => string): MapBarrier[] | null {
  const { start, end } = wall.obstacle;
  const dx = end.x - start.x, dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (wall.obstacle.kind !== 'WALL' || length < openingWidth + 4) return null;
  const center = ((at.x - start.x) * dx + (at.y - start.y) * dy) / length;
  const half = openingWidth / 2;
  if (center - half < 2 || center + half > length - 2) return null;
  const pointAt = (distance: number) => ({ x: start.x + dx * distance / length, y: start.y + dy * distance / length });
  const a = pointAt(center - half), b = pointAt(center + half);
  const wallRunId = wall.wallRunId ?? wall.id;
  return [
    { ...wall, wallRunId, obstacle: { ...wall.obstacle, end: a } },
    { ...wall, wallRunId, ...(wall.finish && !mapFinishesFor(mapBarrierFinishAsset(openingKind)).includes(wall.finish) ? { finish: undefined } : {}), id: makeId(), layer: wall.layer === 'WALLS' ? 'OPENINGS' : wall.layer, obstacle: {
      ...wall.obstacle, start: a, end: b, kind: openingKind, doorState: openingKind === 'DOOR' ? 'CLOSED' : null,
      blocksVision: openingKind === 'DOOR',
    } },
    { ...wall, wallRunId, id: makeId(), obstacle: { ...wall.obstacle, start: b } },
  ];
}
