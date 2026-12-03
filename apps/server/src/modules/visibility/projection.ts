import { sceneGeometryScale, type ScenePoint } from '@nri/contracts/geometry';
import type { VisionBlocker } from '../geometry/lineOfSight.js';
import { createSceneSight, footprintCorners } from './sight.js';
import { and, asc, eq, gt, inArray, isNull } from 'drizzle-orm';
import { sceneGeometry, sceneLayers, sceneObjects, sceneObstacles, scenes, tokens } from '../../db/schema.js';
import type { Transaction } from '../../security/commandAccess.js';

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
export type VisibleObject = { id: string; visible: boolean; deletedAt: Date | null; x: number; y: number; width: number; height: number; rotation: number };

export type PlayerSceneProjection = { tokenIds: Set<string>; objectIds: Set<string>; canSeePoint: (point: ScenePoint) => boolean };
type VisionScene = Pick<typeof scenes.$inferSelect, 'id' | 'width' | 'height' | 'gridSize'>;

export async function readVisionBlockers(tx: Transaction, sceneId: string): Promise<VisionBlocker[]> {
  const rows = await tx.select().from(sceneObstacles).where(and(eq(sceneObstacles.sceneId, sceneId), eq(sceneObstacles.blocksVision, true)));
  return rows.map((obstacle) => ({
    id: obstacle.id,
    start: { x: obstacle.startX / sceneGeometryScale, y: obstacle.startY / sceneGeometryScale },
    end: { x: obstacle.endX / sceneGeometryScale, y: obstacle.endY / sceneGeometryScale },
    kind: obstacle.kind, doorState: obstacle.doorState, visibility: obstacle.visibility, blocksVision: obstacle.blocksVision,
  }));
}

function playerSight(scene: Pick<VisionScene, 'width' | 'height' | 'gridSize'>, viewerUserId: string,
  sourceTokens: Array<Pick<VisionToken, 'ownerUserId' | 'hidden' | 'deletedAt' | 'x' | 'y' | 'visionRadius'>>, blockers: VisionBlocker[]) {
  const { gridSize } = scene;
  const sources = sourceTokens
    .filter((token) => !token.hidden && !token.deletedAt && token.ownerUserId === viewerUserId && token.visionRadius > 0)
    .map((token) => ({ origin: { x: token.x * gridSize, y: token.y * gridSize }, radius: token.visionRadius * gridSize }));
  return createSceneSight(scene, sources, blockers);
}

// Used after the caller has pinned an active LOS scene and current audience.
export async function readSceneSightForPlayers(tx: Transaction, scene: VisionScene, viewerUserIds: Iterable<string>, lockSources = false) {
  const viewerIds = [...new Set(viewerUserIds)];
  if (!viewerIds.length) return new Map<string, ReturnType<typeof playerSight>>();
  const sourceQuery = tx.select({ ownerUserId: tokens.ownerUserId, hidden: tokens.hidden, deletedAt: tokens.deletedAt,
    x: tokens.x, y: tokens.y, visionRadius: tokens.visionRadius }).from(tokens)
    .where(and(eq(tokens.sceneId, scene.id), eq(tokens.hidden, false), isNull(tokens.deletedAt),
      inArray(tokens.ownerUserId, viewerIds), gt(tokens.visionRadius, 0)));
  const [sources, blockers] = await Promise.all([
    lockSources ? sourceQuery.orderBy(asc(tokens.id)).for('share') : sourceQuery,
    readVisionBlockers(tx, scene.id),
  ]);
  return new Map(viewerIds.map((id) => [id, playerSight(scene, id, sources, blockers)]));
}

export async function readPlayerSceneProjection(tx: Transaction, scene: VisionScene, viewerUserId: string) {
  const [settings] = await tx.select({ enabled: sceneGeometry.tacticalVisibilityEnabled }).from(sceneGeometry)
    .where(eq(sceneGeometry.sceneId, scene.id)).limit(1);
  if (!settings?.enabled) return null;

  const [tokenRows, blockers, objectRows] = await Promise.all([
    tx.select().from(tokens).where(and(eq(tokens.sceneId, scene.id), isNull(tokens.deletedAt))),
    readVisionBlockers(tx, scene.id),
    tx.select({ object: sceneObjects, layerVisible: sceneLayers.visibleToPlayers, layerKind: sceneLayers.kind })
      .from(sceneObjects).innerJoin(sceneLayers, and(eq(sceneObjects.layerId, sceneLayers.id), eq(sceneLayers.sceneId, scene.id)))
      .where(and(eq(sceneObjects.sceneId, scene.id), isNull(sceneObjects.deletedAt)))
      .orderBy(asc(sceneObjects.zIndex), asc(sceneObjects.id)),
  ]);
  const projection = projectPlayerScene({ enabled: true, viewerUserId, gridSize: scene.gridSize, sceneWidth: scene.width, sceneHeight: scene.height,
    sourceTokens: tokenRows.filter((token) => token.ownerUserId === viewerUserId), tokens: tokenRows,
    objects: objectRows.filter(({ object, layerVisible, layerKind }) => layerVisible && layerKind !== 'GM').map(({ object }) => object), blockers });
  if (!projection) return null;
  return {
    ...projection,
    tokens: tokenRows.filter(({ id }) => projection.tokenIds.has(id)),
    objects: objectRows.filter(({ object }) => projection.objectIds.has(object.id)).map(({ object }) => object),
  };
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
}): PlayerSceneProjection | null {
  if (!input.enabled) return null;
  const scale = input.gridSize;
  const sight = playerSight({ width: input.sceneWidth, height: input.sceneHeight, gridSize: scale }, input.viewerUserId, input.sourceTokens, input.blockers);
  const tokenIds = new Set(input.tokens.filter((token) => !token.deletedAt && !token.hidden && (
    token.ownerUserId === input.viewerUserId || sight.canSeeFootprint(footprintCorners({
      center: { x: token.x * scale, y: token.y * scale }, width: token.width * scale, height: token.height * scale, rotation: token.rotation,
    }))
  )).map(({ id }) => id));
  const objectIds = new Set(input.objects.filter((object) => !object.deletedAt && object.visible &&
    sight.canSeeFootprint(footprintCorners({ ...object, center: { x: object.x + object.width / 2, y: object.y + object.height / 2 } }))
  ).map(({ id }) => id));
  return { tokenIds, objectIds, canSeePoint: sight.canSeePoint };
}
