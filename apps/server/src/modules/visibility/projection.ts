import { coverCorners, studioSchema, isFordScene } from '@nri/contracts/spatial';
import { spatialDemoCampaignId } from '../../config/runtime.js';
import { sceneGeometryScale, type LinkedSceneSight, type SceneLighting, type ScenePoint, type SceneVision } from '@nri/contracts/geometry';
import type { MapSceneAppearance } from '@nri/contracts/map-studio';
import type { VisionBlocker } from '../geometry/lineOfSight.js';
import { createSceneSight, footprintCorners } from './sight.js';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { memberships, sceneStudios, sceneGeometry, sceneLayers, sceneObjects, sceneObstacles, scenes, tokens } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';
import { readSceneLighting } from '../geometry/lightingState.js';
import { createSceneIllumination, fogAreaIntersects, resolveTokenLights } from './illumination.js';
import { readLinkedCharacterSight } from './characterSight.js';

export type VisionToken = {
  id: string;
  ownerUserId: string | null;
  hidden: boolean;
  deletedAt: Date | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  visionRadius: number;
};

export type VisibleToken = Omit<VisionToken, 'visionRadius'>;
export type VisibleObject = { id: string; visible: boolean; deletedAt: Date | null; x: number; y: number; width: number; height: number; rotation: number; mapAppearance?: MapSceneAppearance | null };

export type PlayerSceneProjection = { tokenIds: Set<string>; objectIds: Set<string>; canSeePoint: (point: ScenePoint) => boolean };
type VisionScene = Pick<typeof scenes.$inferSelect, 'id' | 'width' | 'height' | 'gridSize'>;

export async function readVisionBlockers(tx: Transaction, sceneId: string): Promise<VisionBlocker[]> {
  const rows = await tx.select().from(sceneObstacles).where(eq(sceneObstacles.sceneId, sceneId));
  const segments:VisionBlocker[]=rows.map((obstacle) => ({
    id: obstacle.id,
    start: { x: obstacle.startX / sceneGeometryScale, y: obstacle.startY / sceneGeometryScale },
    end: { x: obstacle.endX / sceneGeometryScale, y: obstacle.endY / sceneGeometryScale },
    kind: obstacle.kind, doorState: obstacle.doorState, visibility: obstacle.visibility, blocksVision: obstacle.blocksVision,
  }));
  if(spatialDemoCampaignId){
    const [studio]=await tx.select({scene:scenes,doc:sceneStudios.document}).from(sceneStudios)
      .innerJoin(scenes,eq(sceneStudios.sceneId,scenes.id))
      .where(and(eq(scenes.id,sceneId),eq(scenes.campaignId,spatialDemoCampaignId)));
    if(studio&&isFordScene(studio.scene)&&studio.scene.gridSize===32){
      for(const prop of studioSchema.parse(studio.doc).props){
        const corners=coverCorners(prop);
        corners.forEach((start,i)=>segments.push({id:prop.id+'-'+i,start,end:corners[(i+1)%4]!,
          kind:'WALL',doorState:null,visibility:'STANDARD',blocksVision:true}));
      }
    }
  }
  return segments;
}

type SightToken = Pick<VisionToken, 'id' | 'ownerUserId' | 'hidden' | 'deletedAt' | 'x' | 'y' | 'visionRadius'>;
type Sight = ReturnType<typeof createSceneSight> & {
  appearance?: (point: ScenePoint) => { monochrome: boolean; minimumBrightness: number };
};
type Override = NonNullable<SceneVision['profiles']>[number];

export function resolveTokenSight(token: Pick<SightToken, 'visionRadius'>, override?: Override, linked?: LinkedSceneSight) {
  if (override) return { profile: override.profile, normalRangeCells: override.normalRangeCells ?? token.visionRadius };
  if (linked) return { profile: linked.profile, normalRangeCells: linked.normalRangeCells };
  return { profile: undefined, normalRangeCells: token.visionRadius };
}

type CharacterPlacement = SightToken & { characterId: string | null };
async function linkedSight(tx: Transaction, sceneId: string, candidates: CharacterPlacement[], lighting: SceneLighting,
  owners: ReadonlySet<string>, lockCharacters = false) {
  if (!lighting.vision?.enabled) return undefined;
  const overrides = new Set(lighting.vision.profiles?.map(({ tokenId }) => tokenId));
  return readLinkedCharacterSight(tx, sceneId,
    candidates.filter(({ id, ownerUserId }) => ownerUserId && owners.has(ownerUserId) && !overrides.has(id)), lockCharacters);
}

async function partySightOwners(tx: Transaction, sceneId: string, lighting: SceneLighting) {
  if (!lighting.vision?.enabled || !lighting.vision.shareParty) return undefined;
  const rows = await tx.select({ userId: memberships.userId }).from(scenes)
    .innerJoin(memberships, eq(scenes.campaignId, memberships.campaignId))
    .where(and(eq(scenes.id, sceneId), eq(memberships.role, 'PLAYER')));
  return new Set(rows.map(({ userId }) => userId));
}

function viewerCanUseSource(owner: string | null, viewer: string, party?: ReadonlySet<string>) {
  return owner !== null && (owner === viewer || !!(party?.has(viewer) && party.has(owner)));
}

function playerSight(scene: Pick<VisionScene, 'width' | 'height' | 'gridSize'>, viewerUserId: string,
  sourceTokens: SightToken[], blockers: VisionBlocker[], lighting?: SceneLighting,
  illuminate?: ReturnType<typeof createSceneIllumination>, party?: ReadonlySet<string>,
  linked?: ReadonlyMap<string, LinkedSceneSight>): Sight {
  const { gridSize } = scene;
  const owned = sourceTokens.filter((token) => !token.hidden && !token.deletedAt && viewerCanUseSource(token.ownerUserId, viewerUserId, party));
  const vision = lighting?.vision;
  if (!vision?.enabled || !illuminate) return createSceneSight(scene, owned.filter(({ visionRadius }) => visionRadius > 0)
    .map(({ x, y, visionRadius }) => ({ origin: { x: x * gridSize, y: y * gridSize }, radius: visionRadius * gridSize })), blockers);
  const profiles = new Map(vision.profiles?.map(entry => [entry.tokenId, entry]));
  const feetPerCell = vision.feetPerCell ?? 5;
  const hiddenAreas = vision.fogAreas?.filter(({ effect }) => effect === 'HIDE') ?? [];
  const sources = owned.flatMap((token) => {
    const { profile, normalRangeCells } = resolveTokenSight(token, profiles.get(token.id), linked?.get(token.id));
    const capabilities = profile?.capabilities ?? [{ sense: 'normal' } as const];
    const origin = { x: token.x * gridSize, y: token.y * gridSize };
    return capabilities.flatMap((capability) => {
      // Vibrations and undefined campaign senses must not disclose map pixels or an entity projection.
      if (capability.sense === 'tremorsense' || capability.sense === 'defined' ||
        (profile?.blinded && capability.sense !== 'blindsight')) return [];
      const radius = (capability.sense === 'normal' ? normalRangeCells : capability.rangeFt / feetPerCell) * gridSize;
      if (!radius) return [];
      return [{ sense: capability.sense, sight: createSceneSight(scene, [{ origin, radius }], blockers) }];
    });
  });
  const anySight = (points: ScenePoint[], { light, obscurement }: ReturnType<typeof illuminate>, required?: 'darkvision' | 'truesight') => {
    return sources.some(({ sense, sight }) => {
      if (required && sense !== required) return false;
      if (sense !== 'blindsight') {
        if (obscurement === 'heavy') return false;
        if (sense === 'normal' && light !== 'bright' && light !== 'dim') return false;
        if (sense === 'darkvision' && light === 'magical-darkness') return false;
      }
      return points.length === 1 ? sight.canSeePoint(points[0]!) : sight.canSeeFootprint(points);
    });
  };
  const canSee = (points: ScenePoint[]) => sources.length > 0 && !hiddenAreas.some((area) => fogAreaIntersects(area, points)) &&
    anySight(points, illuminate(points));
  return {
    hasSightSource: sources.some(source => source.sight.hasSightSource),
    canSeePoint: (point) => canSee([point]), canSeeFootprint: canSee,
    appearance: (point) => {
      const points = [point];
      const perception = illuminate(points);
      if ((perception.light === 'darkness' || perception.light === 'magical-darkness') && anySight(points, perception, 'truesight'))
        return { monochrome: false, minimumBrightness: .85 };
      if (perception.light === 'darkness' && anySight(points, perception, 'darkvision'))
        return { monochrome: true, minimumBrightness: .62 };
      if (perception.light === 'dim' && anySight(points, perception, 'darkvision'))
        return { monochrome: false, minimumBrightness: .85 };
      return { monochrome: false, minimumBrightness: 0 };
    },
  };
}

// Used after the caller has pinned an active LOS scene and current audience.
export async function readSceneSightForPlayers(tx: Transaction, scene: VisionScene, viewerUserIds: Iterable<string>, lockSources = false) {
  const viewerIds = [...new Set(viewerUserIds)];
  const [storedLighting, blockers] = await Promise.all([readSceneLighting(tx, scene.id), readVisionBlockers(tx, scene.id)]);
  const party = await partySightOwners(tx, scene.id, storedLighting);
  const ownerIds = [...new Set([...viewerIds, ...(party ?? [])])];
  const anchorIds = storedLighting.lights.flatMap(({ tokenId }) => tokenId ? [tokenId] : []);
  const sourceQuery = tx.select({ id: tokens.id, ownerUserId: tokens.ownerUserId, hidden: tokens.hidden, deletedAt: tokens.deletedAt,
    x: tokens.x, y: tokens.y, visionRadius: tokens.visionRadius, characterId: tokens.characterId }).from(tokens)
    .where(and(eq(tokens.sceneId, scene.id), eq(tokens.hidden, false), isNull(tokens.deletedAt),
      or(inArray(tokens.ownerUserId, ownerIds), inArray(tokens.id, anchorIds))));
  const orderedSources = sourceQuery.orderBy(asc(tokens.id));
  const sources = await (lockSources ? orderedSources.for('share') : orderedSources);
  const lighting = resolveTokenLights(storedLighting, sources, scene.gridSize);
  const linked = await linkedSight(tx, scene.id, sources, lighting, new Set(ownerIds), lockSources);
  const profiles = new Map(lighting.vision?.profiles?.map(entry => [entry.tokenId, entry]));
  const illuminate = lighting.vision?.enabled ? createSceneIllumination(scene, lighting, blockers) : undefined;
  const byViewer = new Map(viewerIds.map((id) => [id, playerSight(scene, id, sources, blockers, lighting, illuminate, party, linked)]));
  const depiction = (id: string) => lighting.vision?.enabled ? sources.filter(({ ownerUserId }) => viewerCanUseSource(ownerUserId, id, party))
    .map(token => [token.id, token.x, token.y, resolveTokenSight(token, profiles.get(token.id), linked?.get(token.id))]) : [];
  return { lighting, blockers, byViewer, depiction };
}

export async function readPlayerSceneProjection(tx: Transaction, scene: VisionScene, viewerUserId: string) {
  const [settings] = await tx.select({ enabled: sceneGeometry.tacticalVisibilityEnabled, lighting: sceneGeometry.lighting }).from(sceneGeometry)
    .where(eq(sceneGeometry.sceneId, scene.id)).limit(1);
  if (!settings?.enabled) return null;

  const [tokenRows, blockers, objectRows, party] = await Promise.all([
    tx.select().from(tokens).where(and(eq(tokens.sceneId, scene.id), isNull(tokens.deletedAt))),
    readVisionBlockers(tx, scene.id),
    tx.select({ object: sceneObjects, layerVisible: sceneLayers.visibleToPlayers, layerKind: sceneLayers.kind })
      .from(sceneObjects).innerJoin(sceneLayers, and(eq(sceneObjects.layerId, sceneLayers.id), eq(sceneLayers.sceneId, scene.id)))
      .where(and(eq(sceneObjects.sceneId, scene.id), isNull(sceneObjects.deletedAt)))
      .orderBy(asc(sceneObjects.zIndex), asc(sceneObjects.id)),
    partySightOwners(tx, scene.id, settings.lighting),
  ]);
  const linked = await linkedSight(tx, scene.id, tokenRows, settings.lighting, new Set([viewerUserId, ...(party ?? [])]));
  const projection = projectPlayerScene({ enabled: true, viewerUserId, gridSize: scene.gridSize, sceneWidth: scene.width, sceneHeight: scene.height,
    sourceTokens: tokenRows, tokens: tokenRows,
    objects: objectRows.filter(({ object, layerVisible, layerKind }) => layerVisible && layerKind !== 'GM').map(({ object }) => object), blockers,
    lighting: resolveTokenLights(settings.lighting, tokenRows, scene.gridSize), party, linked });
  if (!projection) return null;
  return {
    ...projection,
    tokens: tokenRows.filter(({ id }) => projection.tokenIds.has(id)),
    objects: objectRows.filter(({ object }) => projection.objectIds.has(object.id)).map(({ object }) => object),
  };
}

// The advertised roof contains only the exterior envelope. Sample the space on
// the outside of its façade so an opaque exterior wall does not erase the roof.
function roofExteriorVisible(roof: NonNullable<MapSceneAppearance['roof']>, sight: Sight, grid: number) {
  const polygon = roof.footprint ?? roof.contour;
  const signedArea = polygon.reduce((sum, a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    return sum + a.x * b.y - a.y * b.x;
  }, 0);
  const reach = Math.min(20, grid * .42);
  return polygon.some((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (!length || !signedArea) return false;
    const steps = Math.max(2, Math.min(16, Math.ceil(length / grid)));
    const side = Math.sign(signedArea);
    for (let j = 0; j < steps; j++) {
      const t = (j + .5) / steps;
      if (sight.canSeePoint({ x: a.x + dx * t + side * reach * dy / length, y: a.y + dy * t - side * reach * dx / length })) return true;
    }
    return false;
  });
}

/**
 * Projects a public scene snapshot for one Player. Token positions and vision radii use grid units;
 * obstacles and objects use scene pixels, so token values are scaled by the scene grid size.
 */
export function projectPlayerScene(input: {
  enabled: boolean;
  viewerUserId: string;
  gridSize: number;
  sceneWidth: number;
  sceneHeight: number;
  sourceTokens: VisionToken[];
  tokens: VisibleToken[];
  objects: VisibleObject[];
  blockers: VisionBlocker[];
  lighting?: SceneLighting;
  party?: ReadonlySet<string> | undefined;
  linked?: ReadonlyMap<string, LinkedSceneSight> | undefined;
}): PlayerSceneProjection | null {
  if (!input.enabled) return null;
  const scale = input.gridSize;
  const scene = { width: input.sceneWidth, height: input.sceneHeight, gridSize: scale };
  const illuminate = input.lighting?.vision?.enabled ? createSceneIllumination(scene, input.lighting, input.blockers) : undefined;
  const sight = playerSight(scene, input.viewerUserId, input.sourceTokens, input.blockers, input.lighting, illuminate, input.party, input.linked);
  const tokenIds = new Set(input.tokens.filter((token) => !token.deletedAt && !token.hidden && (
    token.ownerUserId === input.viewerUserId || sight.canSeeFootprint(footprintCorners({
      center: { x: token.x * scale, y: token.y * scale }, width: token.width * scale, height: token.height * scale, rotation: token.rotation,
    }))
  )).map(({ id }) => id));
  const objectIds = new Set(input.objects.filter((object) => !object.deletedAt && object.visible && (
    sight.canSeeFootprint(footprintCorners({ ...object, center: { x: object.x + object.width / 2, y: object.y + object.height / 2 } })) ||
    Boolean(object.mapAppearance?.roof && roofExteriorVisible(object.mapAppearance.roof, sight, scale))
  )).map(({ id }) => id));
  return { tokenIds, objectIds, canSeePoint: sight.canSeePoint };
}
